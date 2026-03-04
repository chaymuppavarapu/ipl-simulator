"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import {
  IPL_TEAMS,
  LOCAL_STORAGE_KEYS,
  LocalSession,
  Room,
  Team
} from "@/lib/types";
import AuctionRules from "@/components/AuctionRules";

type Mode = "unknown" | "owner" | "spectator";

function readLocalSession(): LocalSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEYS.SESSION);
    if (!raw) return null;
    return JSON.parse(raw) as LocalSession;
  } catch {
    return null;
  }
}

function writeLocalSession(session: LocalSession) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    LOCAL_STORAGE_KEYS.SESSION,
    JSON.stringify(session)
  );
}

function clearLocalSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LOCAL_STORAGE_KEYS.SESSION);
}

export default function RoomPage() {
  const params = useParams<{ roomId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();

  const roomId = params.roomId;
  const queryName = searchParams.get("name") ?? "";

  const [room, setRoom] = useState<Room | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [mode, setMode] = useState<Mode>("unknown");
  const [controlledTeamId, setControlledTeamId] = useState<string | null>(null);
  const [loadingTeamPick, setLoadingTeamPick] = useState<string | null>(null);
  const [startingAuction, setStartingAuction] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(true);

  // Initial guard: if no name in query and no local session, send home.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const localSession = readLocalSession();
    if (!queryName && !localSession) {
      router.replace("/");
    }
  }, [queryName, router]);

  // Load room + teams and verify any existing local session.
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setError(null);

      const { data: roomData, error: roomErr } = await supabase
        .from("rooms")
        .select("*")
        .eq("id", roomId)
        .single<Room>();

      if (roomErr || !roomData) {
        if (!cancelled) {
          setError("Room not found.");
          router.replace("/");
        }
        return;
      }

      if (!cancelled) setRoom(roomData);

      const { data: teamData, error: teamErr } = await supabase
        .from("teams")
        .select("*")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .returns<Team[]>();

      if (!cancelled) {
        if (teamErr || !teamData) {
          setTeams([]);
        } else {
          setTeams(teamData);
        }
      }

      // Verify local session if present.
      const localSession = readLocalSession();
      if (!localSession || localSession.roomId !== roomId) {
        if (!cancelled) {
          setMode("unknown");
          setControlledTeamId(null);
        }
        return;
      }

      const { data: myTeam, error: myTeamErr } = await supabase
        .from("teams")
        .select("*")
        .eq("id", localSession.teamId)
        .eq("room_id", roomId)
        .eq("session_id", localSession.sessionId)
        .single<Team>();

      if (!cancelled) {
        if (myTeamErr || !myTeam) {
          // Session invalid → spectator mode, clear session.
          clearLocalSession();
          setMode("spectator");
          setControlledTeamId(null);
        } else {
          setMode("owner");
          setControlledTeamId(myTeam.id);
        }
      }
    }

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, [roomId, router]);

  // Realtime subscriptions for teams + room status.
  useEffect(() => {
    if (!roomId) return;

    const channel = supabase
      .channel(`room-${roomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "teams", filter: `room_id=eq.${roomId}` },
        (payload) => {
          setTeams((current) => {
            if (payload.eventType === "INSERT") {
              const newTeam = payload.new as Team;
              if (current.find((t) => t.id === newTeam.id)) return current;
              return [...current, newTeam];
            }
            if (payload.eventType === "UPDATE") {
              const updated = payload.new as Team;
              return current.map((t) => (t.id === updated.id ? updated : t));
            }
            if (payload.eventType === "DELETE") {
              const deleted = payload.old as Team;
              return current.filter((t) => t.id !== deleted.id);
            }
            return current;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === "UPDATE") {
            setRoom((current) =>
              current ? { ...(current as Room), ...(payload.new as Partial<Room>) } : (payload.new as Room)
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  const selectedCount = teams.length;

  const playerName = useMemo(() => {
    if (queryName) return queryName;
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(LOCAL_STORAGE_KEYS.PLAYER_NAME) ?? "";
  }, [queryName]);

  async function handlePickTeam(teamName: string) {
    if (!room || mode === "spectator") return;
    if (controlledTeamId) return;

    const taken = teams.some((t) => t.team_name === teamName);
    if (taken) return;

    setError(null);
    setLoadingTeamPick(teamName);
    try {
      const sessionId = crypto.randomUUID();

      const { data, error: insertErr } = await supabase
        .from("teams")
        .insert({
          room_id: roomId,
          team_name: teamName,
          owner_name: playerName || "Anonymous",
          session_id: sessionId,
          purse_remaining: room.budget
        })
        .select()
        .single<Team>();

      if (insertErr || !data) {
        throw insertErr ?? new Error("Failed to claim team.");
      }

      const session: LocalSession = {
        roomId,
        teamId: data.id,
        teamName: data.team_name,
        sessionId
      };
      writeLocalSession(session);
      setControlledTeamId(data.id);
      setMode("owner");
    } catch (e: any) {
      console.error(e);
      setError(e.message ?? "Could not pick team.");
    } finally {
      setLoadingTeamPick(null);
    }
  }

  async function handleStartAuction() {
    if (!room) return;
    if (!controlledTeamId) return; // only actual participants can start
    if (selectedCount < 2) return;
    if (showRules) return; // must acknowledge rules first

    setError(null);
    setStartingAuction(true);
    try {
      const { error: updateErr } = await supabase
        .from("rooms")
        .update({ status: "live" })
        .eq("id", roomId);

      if (updateErr) throw updateErr;
      router.push(`/auction/${roomId}`);
    } catch (e: any) {
      console.error(e);
      setError(e.message ?? "Failed to start auction.");
    } finally {
      setStartingAuction(false);
    }
  }

  if (!room) {
    return (
      <div className="flex items-center justify-center">
        <p className="text-sm text-slate-400">Loading room…</p>
      </div>
    );
  }

  const isLive = room.status === "live";

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs">
        <div className="space-y-1">
          <p className="text-slate-300">
            Room: <span className="font-mono text-slate-100">{room.id}</span>
          </p>
          <p className="text-slate-400">
            Host: <span className="font-medium text-slate-100">{room.name}</span>
          </p>
          <p className="text-slate-400">
            Budget: <span className="font-semibold text-emerald-400">{room.budget} Cr</span> · Squad size:{" "}
            <span className="font-semibold text-emerald-400">{room.squad_size}</span> · Timer:{" "}
            <span className="font-semibold text-emerald-400">{room.timer_seconds}s</span>
          </p>
        </div>
        <div className="space-y-1 text-right">
          <p className="text-slate-400">
            You are{" "}
            <span className="font-semibold text-slate-100">
              {playerName || "Anonymous"}
            </span>
          </p>
          <p className="text-slate-400">
            Mode:{" "}
            <span className="font-semibold text-slate-100">
              {mode === "spectator"
                ? "Spectator"
                : controlledTeamId
                ? "Team owner"
                : "Waiting to pick a team"}
            </span>
          </p>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="mt-1 text-[11px] text-emerald-400 underline-offset-2 hover:underline"
          >
            View rules
          </button>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/40 p-5">
        <header className="flex items-center justify-between text-sm">
          <div>
            <h2 className="font-semibold text-slate-50">Select your team</h2>
            <p className="text-xs text-slate-400">
              First come, first serve. Once a team is taken, it is locked.
            </p>
          </div>
          <div className="text-xs text-slate-400">
            Selected teams:{" "}
            <span className="font-semibold text-emerald-400">
              {selectedCount}
            </span>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {IPL_TEAMS.map((teamName) => {
            const team = teams.find((t) => t.team_name === teamName);
            const isTaken = !!team;
            const isMine = team && team.id === controlledTeamId;

            return (
              <button
                key={teamName}
                type="button"
                disabled={
                  isTaken ||
                  !!controlledTeamId ||
                  mode === "spectator" ||
                  !!loadingTeamPick
                }
                onClick={() => handlePickTeam(teamName)}
                className={[
                  "flex flex-col items-start rounded-lg border px-3 py-2 text-left text-xs transition",
                  isMine
                    ? "border-emerald-400 bg-emerald-500/10"
                    : isTaken
                    ? "border-slate-800 bg-slate-900/60 opacity-60"
                    : "border-slate-700 bg-slate-900/40 hover:border-emerald-400 hover:bg-slate-900",
                  loadingTeamPick === teamName ? "opacity-60" : ""
                ].join(" ")}
              >
                <span className="font-medium text-slate-50">
                  {teamName}
                </span>
                <span className="mt-1 text-[11px] uppercase tracking-wide text-slate-400">
                  {isMine
                    ? "Your team"
                    : isTaken
                    ? `Taken by ${team?.owner_name ?? "Unknown"}`
                    : "Available"}
                </span>
              </button>
            );
          })}
        </div>

        {error && (
          <p className="text-xs text-rose-400" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs">
        <div className="space-y-1">
          <p className="text-slate-300">
            At least <span className="font-semibold">2 teams</span> must be
            selected to start the auction.
          </p>
          <p className="text-slate-400">
            Once started, team ownership is locked. Refreshing the page keeps
            you with the same team in this browser.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          {isLive && (
            <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-400">
              Auction already live
            </p>
          )}
          <button
            type="button"
            onClick={handleStartAuction}
            disabled={
              startingAuction ||
              !controlledTeamId ||
              selectedCount < 2 ||
              isLive
            }
            className="inline-flex items-center justify-center rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLive
              ? "Go to auction"
              : startingAuction
              ? "Starting…"
              : "Start Auction"}
          </button>
          {isLive && (
            <button
              type="button"
              onClick={() => router.push(`/auction/${roomId}`)}
              className="text-[11px] text-slate-400 underline-offset-2 hover:underline"
            >
              Open auction page
            </button>
          )}
        </div>
      </section>

      {showRules && (
        <AuctionRules
          onAcknowledge={() => {
            setShowRules(false);
          }}
        />
      )}
    </div>
  );
}

