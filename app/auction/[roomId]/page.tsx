"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import {
  LOCAL_STORAGE_KEYS,
  LocalSession,
  Room,
  Team,
  Player,
  Bid,
  TeamPlayer
} from "@/lib/types";

type Mode = "owner" | "spectator";

interface WinnerSummary {
  teamId: string;
  teamName: string;
  score: number;
  breakdown: { teamName: string; score: number }[];
}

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

function currentRoomTimerSeconds(room: Room | null): number {
  return room?.timer_seconds ?? 30;
}

// Helper to pick next player by base-price slabs:
// 2.0 Cr first, then 1.5, 1.0, 0.75, 0.5, 0.3, then any others by highest price.
function pickNextByBasePrice(allPlayers: Player[], usedIds: Set<string>): Player | null {
  const remaining = allPlayers.filter((p) => !usedIds.has(p.id));
  if (!remaining.length) return null;

  const slabs = [2.0, 1.5, 1.0, 0.75, 0.5, 0.3];

  for (const slab of slabs) {
    const inSlab = remaining.filter(
      (p) => Math.abs(Number(p.base_price) - slab) < 0.001
    );
    if (inSlab.length) {
      return inSlab[Math.floor(Math.random() * inSlab.length)] ?? null;
    }
  }

  // Fallback: highest base price remaining, random among that group
  let maxPrice = Math.max(...remaining.map((p) => Number(p.base_price)));
  const top = remaining.filter((p) => Number(p.base_price) === maxPrice);
  return top[Math.floor(Math.random() * top.length)] ?? null;
}

function pickNextByPriceThenRole(allPlayers: Player[]): Player | null {
  const remaining = allPlayers.filter((p) => !p.is_sold);
  if (!remaining.length) return null;

  const slabs = [2.0, 1.5, 1.0, 0.75, 0.5, 0.3];
  const roleOrderBySlab: Record<string, Array<Player["role"]>> = {
    "2": ["BAT", "WK", "AR", "BOWL"],
    "1.5": ["BAT", "AR", "WK", "BOWL"],
    "1": ["BAT", "WK", "AR", "BOWL"],
    "0.75": ["BAT", "WK", "AR", "BOWL"],
    "0.5": ["BAT", "WK", "AR", "BOWL"],
    "0.3": ["BAT", "WK", "AR", "BOWL"]
  };

  const within = (price: number, p: Player) =>
    Math.abs(Number(p.base_price) - price) < 0.001;

  for (const slab of slabs) {
    const inSlab = remaining.filter((p) => within(slab, p));
    if (!inSlab.length) continue;

    const roleOrder = roleOrderBySlab[String(slab)] ?? [
      "BAT",
      "WK",
      "AR",
      "BOWL"
    ];

    for (const role of roleOrder) {
      const group = inSlab.filter((p) => p.role === role);
      if (group.length) {
        return group[Math.floor(Math.random() * group.length)] ?? null;
      }
    }

    return inSlab[Math.floor(Math.random() * inSlab.length)] ?? null;
  }

  // Fallback: highest base price remaining, and apply role ordering within that price.
  const maxPrice = Math.max(...remaining.map((p) => Number(p.base_price)));
  const top = remaining.filter((p) => Number(p.base_price) === maxPrice);
  const fallbackRoleOrder: Array<Player["role"]> = ["BAT", "WK", "AR", "BOWL"];
  for (const role of fallbackRoleOrder) {
    const group = top.filter((p) => p.role === role);
    if (group.length) return group[Math.floor(Math.random() * group.length)] ?? null;
  }
  return top[Math.floor(Math.random() * top.length)] ?? null;
}

export default function AuctionPage() {
  const params = useParams<{ roomId: string }>();
  const router = useRouter();
  const roomId = params.roomId;

  const [room, setRoom] = useState<Room | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [bids, setBids] = useState<Bid[]>([]);
  const [teamPlayers, setTeamPlayers] = useState<TeamPlayer[]>([]);
  const [playersById, setPlayersById] = useState<Record<string, Player>>({});
  const [mode, setMode] = useState<Mode>("spectator");
  const [controlledTeamId, setControlledTeamId] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [placingBid, setPlacingBid] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [winner, setWinner] = useState<WinnerSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finalizeKeyRef = useRef<string | null>(null);
  const hasComputedWinnerRef = useRef(false);

  const myTeam = useMemo(
    () => teams.find((t) => t.id === controlledTeamId) ?? null,
    [teams, controlledTeamId]
  );

  const highestBid = useMemo(() => {
    if (!currentPlayer) return null;
    const relevant = bids.filter((b) => b.player_id === currentPlayer.id);
    if (!relevant.length) return null;
    return relevant.reduce((max, b) => (b.amount > max.amount ? b : max), relevant[0]);
  }, [bids, currentPlayer]);

  const myPlayers = useMemo(() => {
    if (!controlledTeamId) return [];
    return teamPlayers.filter((tp) => tp.team_id === controlledTeamId);
  }, [teamPlayers, controlledTeamId]);

  const mySquadFull = useMemo(() => {
    if (!room || !controlledTeamId) return false;
    return (
      teamPlayers.filter((tp) => tp.team_id === controlledTeamId).length >=
      room.squad_size
    );
  }, [room, teamPlayers, controlledTeamId]);

  const canBid = useMemo(() => {
    if (!room || !currentPlayer || !myTeam) return false;
    if (mode === "spectator") return false;
    if (mySquadFull) return false;
    if (remainingMs === null || remainingMs <= 0) return false;
    return true;
  }, [room, currentPlayer, myTeam, mode, mySquadFull, remainingMs]);

  // Bootstrap: validate room, status, session, and load initial data.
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

      if (roomData.status !== "live") {
        router.replace(`/room/${roomId}`);
        return;
      }

      if (!cancelled) {
        setRoom(roomData);
      }

      const localSession = readLocalSession();
      if (localSession && localSession.roomId === roomId) {
        const { data: myTeamData } = await supabase
          .from("teams")
          .select("*")
          .eq("id", localSession.teamId)
          .eq("room_id", roomId)
          .eq("session_id", localSession.sessionId)
          .single<Team>();

        if (myTeamData && !cancelled) {
          setControlledTeamId(myTeamData.id);
          setMode("owner");
        }
      }

      const { data: teamsData } = await supabase
        .from("teams")
        .select("*")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .returns<Team[]>();

      if (!cancelled && teamsData) {
        setTeams(teamsData);
      }

      const teamIds = (teamsData ?? []).map((t) => t.id);

      if (teamIds.length) {
        const { data: teamPlayersData } = await supabase
          .from("team_players")
          .select("*")
          .in("team_id", teamIds)
          .returns<TeamPlayer[]>();

        if (!cancelled && teamPlayersData) {
          setTeamPlayers(teamPlayersData);
        }
      }

      // Load all players once so we can show names in team panels.
      const { data: allPlayers } = await supabase
        .from("players")
        .select("*")
        .returns<Player[]>();

      if (!cancelled && allPlayers) {
        const map: Record<string, Player> = {};
        for (const p of allPlayers) {
          map[p.id] = p;
        }
        setPlayersById(map);
      }

      if (roomData.current_player_id) {
        const { data: playerData } = await supabase
          .from("players")
          .select("*")
          .eq("id", roomData.current_player_id)
          .single<Player>();

        if (!cancelled && playerData) {
          setCurrentPlayer(playerData);
        }

        const { data: bidsData } = await supabase
          .from("bids")
          .select("*")
          .eq("room_id", roomId)
          .eq("player_id", roomData.current_player_id)
          .order("created_at", { ascending: true })
          .returns<Bid[]>();

        if (!cancelled && bidsData) {
          setBids(bidsData);
        }
      } else {
        // No current player yet → load the first one.
        await advanceToNextPlayer(roomData, teamsData ?? [], teamIds);
      }
    }

    async function advanceToNextPlayer(
      currentRoom: Room,
      roomTeams: Team[],
      teamIds: string[]
    ) {
      if (!roomTeams.length) return;

      const { data: allPlayers } = await supabase
        .from("players")
        .select("*")
        .returns<Player[]>();

      if (!allPlayers) return;

      const next = pickNextByPriceThenRole(allPlayers);
      if (!next) {
        // No more players → mark finished.
        await supabase
          .from("rooms")
          .update({
            status: "finished",
            current_player_id: null,
            bid_end_time: null
          })
          .eq("id", currentRoom.id);
        return;
      }
      const bidEnd = new Date(
        Date.now() + currentRoom.timer_seconds * 1000
      ).toISOString();

      await supabase
        .from("rooms")
        .update({
          current_player_id: next.id,
          current_bid: Number(next.base_price),
          current_bid_team_id: null,
          bid_end_time: bidEnd
        })
        .eq("id", currentRoom.id);
    }

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, [roomId, router]);

  // Realtime updates for rooms, teams, bids, and team_players.
  useEffect(() => {
    if (!roomId) return;

    const channel = supabase
      .channel(`auction-${roomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        async (payload) => {
          const updated = payload.new as Room;
          setRoom(updated);

          if (updated.status === "finished") {
            await computeWinners(updated);
          }

          if (updated.current_player_id) {
            const { data: playerData } = await supabase
              .from("players")
              .select("*")
              .eq("id", updated.current_player_id)
              .single<Player>();
            if (playerData) {
              setCurrentPlayer(playerData);
            }

            const { data: bidsData } = await supabase
              .from("bids")
              .select("*")
              .eq("room_id", roomId)
              .eq("player_id", updated.current_player_id)
              .order("created_at", { ascending: true })
              .returns<Bid[]>();

            if (bidsData) setBids(bidsData);
          } else {
            setCurrentPlayer(null);
            setBids([]);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "teams", filter: `room_id=eq.${roomId}` },
        (payload) => {
          setTeams((current) => {
            if (payload.eventType === "INSERT") {
              const team = payload.new as Team;
              if (current.find((t) => t.id === team.id)) return current;
              return [...current, team];
            }
            if (payload.eventType === "UPDATE") {
              const team = payload.new as Team;
              return current.map((t) => (t.id === team.id ? team : t));
            }
            return current;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bids", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const bid = payload.new as Bid;
          setBids((current) => {
            if (payload.eventType === "INSERT") return [...current, bid];
            if (payload.eventType === "UPDATE") {
              return current.map((b) => (b.id === bid.id ? bid : b));
            }
            if (payload.eventType === "DELETE") {
              const old = payload.old as Bid;
              return current.filter((b) => b.id !== old.id);
            }
            return current;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_players" },
        (payload) => {
          const tp = payload.new as TeamPlayer;
          setTeamPlayers((current) => {
            if (payload.eventType === "INSERT") {
              if (current.find((x) => x.id === tp.id)) return current;
              return [...current, tp];
            }
            if (payload.eventType === "UPDATE") {
              return current.map((x) => (x.id === tp.id ? tp : x));
            }
            if (payload.eventType === "DELETE") {
              const old = payload.old as TeamPlayer;
              return current.filter((x) => x.id !== old.id);
            }
            return current;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  // Timer based on bid_end_time.
  useEffect(() => {
    if (!room?.bid_end_time) {
      setRemainingMs(null);
      return;
    }

    const update = () => {
      const end = new Date(room.bid_end_time!).getTime();
      const now = Date.now();
      const diff = end - now;
      setRemainingMs(diff > 0 ? diff : 0);
    };

    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [room?.bid_end_time]);

  // When timer ends and room is live, try to finalize the player once per bid_end_time.
  useEffect(() => {
    if (!room || room.status !== "live") return;
    if (!room.bid_end_time || remainingMs === null || remainingMs > 0) return;
    if (!currentPlayer) return;

    const key = room.bid_end_time;
    if (finalizeKeyRef.current === key) return;
    finalizeKeyRef.current = key;

    // Only team owners attempt to finalize; spectators skip.
    if (!controlledTeamId) return;

    void finalizeCurrentPlayer(room, teams);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingMs, room, currentPlayer, controlledTeamId, teams]);

  async function finalizeCurrentPlayer(currentRoom: Room, roomTeams: Team[]) {
    if (!currentRoom.current_player_id || finalizing) return;
    setFinalizing(true);
    try {
      // Claim finalization so only ONE client advances the player.
      const { data: claimed, error: claimErr } = await supabase
        .from("rooms")
        .update({ bid_end_time: null })
        .eq("id", roomId)
        .eq("bid_end_time", currentRoom.bid_end_time)
        .select("*")
        .maybeSingle<Room>();

      if (claimErr || !claimed) {
        return; // another client already finalized
      }

      const winningTeamId = claimed.current_bid_team_id ?? null;
      const winningAmount =
        claimed.current_bid != null ? Number(claimed.current_bid) : null;

      if (winningTeamId && winningAmount != null) {
        const winningTeam = roomTeams.find((t) => t.id === winningTeamId);
        if (winningTeam) {
          // Check if this player is already assigned to this team; if so, skip
          // purse update and insert to avoid double effects from multiple clients.
          const { data: existingTp } = await supabase
            .from("team_players")
            .select("id")
            .eq("team_id", winningTeamId)
            .eq("player_id", claimed.current_player_id)
            .maybeSingle();

          if (!existingTp) {
            const newPurse =
              Number(winningTeam.purse_remaining) - Number(winningAmount);

            await supabase.from("team_players").insert({
              team_id: winningTeamId,
              player_id: claimed.current_player_id,
              price: winningAmount
            });

            await supabase
              .from("teams")
              .update({ purse_remaining: newPurse })
              .eq("id", winningTeamId);
          }
        }
      }

      // Mark player as sold/processed so they never re-appear.
      await supabase
        .from("players")
        .update({ is_sold: true })
        .eq("id", claimed.current_player_id);

      const teamIds = roomTeams.map((t) => t.id);
      const { data: allPlayers } = await supabase
        .from("players")
        .select("*")
        .returns<Player[]>();

      const nextAvailable = allPlayers ? pickNextByPriceThenRole(allPlayers) : null;

      const playersPerTeam: Record<string, number> = {};
      const { data: used } = await supabase
        .from("team_players")
        .select("player_id, team_id")
        .in("team_id", teamIds)
        .returns<TeamPlayer[]>();

      for (const tp of used ?? []) {
        playersPerTeam[tp.team_id] = (playersPerTeam[tp.team_id] ?? 0) + 1;
      }

      const allSquadsFull =
        roomTeams.length > 0 &&
        roomTeams.every(
          (t) => (playersPerTeam[t.id] ?? 0) >= currentRoom.squad_size
        );

      if (!nextAvailable || allSquadsFull) {
        await supabase
          .from("rooms")
          .update({
            status: "finished",
            current_player_id: null,
            current_bid: null,
            current_bid_team_id: null,
            bid_end_time: null
          })
          .eq("id", currentRoom.id);
        await computeWinners(currentRoom);
      } else {
        const bidEnd = new Date(
          Date.now() + currentRoom.timer_seconds * 1000
        ).toISOString();

        await supabase
          .from("rooms")
          .update({
            current_player_id: nextAvailable.id,
            current_bid: Number(nextAvailable.base_price),
            current_bid_team_id: null,
            bid_end_time: bidEnd
          })
          .eq("id", currentRoom.id);
      }
    } finally {
      setFinalizing(false);
    }
  }

  async function computeWinners(currentRoom: Room) {
    if (hasComputedWinnerRef.current) return;
    hasComputedWinnerRef.current = true;

    const { data: roomTeams } = await supabase
      .from("teams")
      .select("*")
      .eq("room_id", currentRoom.id)
      .returns<Team[]>();

    if (!roomTeams || !roomTeams.length) return;

    const teamIds = roomTeams.map((t) => t.id);

    const { data: tps } = await supabase
      .from("team_players")
      .select("*")
      .in("team_id", teamIds)
      .returns<TeamPlayer[]>();

    const playerIds = Array.from(new Set((tps ?? []).map((tp) => tp.player_id)));
    if (!playerIds.length) return;

    const { data: players } = await supabase
      .from("players")
      .select("*")
      .in("id", playerIds)
      .returns<Player[]>();

    if (!players) return;

    const playerMap = new Map(players.map((p) => [p.id, p]));
    const scores: { teamId: string; teamName: string; score: number }[] = [];

    for (const team of roomTeams) {
      const teamTps = (tps ?? []).filter((tp) => tp.team_id === team.id);
      const squadSize = teamTps.length;

      // Count roles, overseas, uncapped
      let bat = 0;
      let bowl = 0;
      let ar = 0;
      let wk = 0;
      let overseas = 0;
      let uncapped = 0;

      let playerStrength = 0;

      for (const tp of teamTps) {
        const p = playerMap.get(tp.player_id);
        if (!p) continue;

        // Player strength: prefer overall_rating if provided, else derive from sub-ratings
        if (p.overall_rating != null) {
          playerStrength += Number(p.overall_rating);
        } else {
          playerStrength +=
            p.batting_rating * 1 + p.bowling_rating * 1 + p.fielding_rating * 0.5;
        }

        // Role counts
        switch (p.role) {
          case "BAT":
            bat++;
            break;
          case "BOWL":
            bowl++;
            break;
          case "AR":
            ar++;
            break;
          case "WK":
            wk++;
            break;
        }

        // Overseas
        const country = (p.country ?? "").toLowerCase();
        if (country && country !== "india") {
          overseas++;
        }

        // Uncapped
        const capped = (p.capped_status ?? "").toLowerCase();
        if (capped.includes("uncapped")) {
          uncapped++;
        }
      }

      // Squad Balance Bonus / Penalty
      const validSquadSize = squadSize >= 18 && squadSize <= 25;
      const validRoles =
        bat >= 7 &&
        bat <= 12 &&
        bowl >= 6 &&
        bowl <= 10 &&
        ar >= 3 &&
        ar <= 6 &&
        wk >= 2 &&
        wk <= 4 &&
        overseas <= 8 &&
        uncapped >= 6;

      let squadBonus = 0;
      if (validSquadSize && validRoles) {
        squadBonus += 150;
      } else {
        squadBonus -= 150;
      }

      // Budget Efficiency Bonus
      const remainingPurse = Number(team.purse_remaining ?? 0);
      const budgetBonus = remainingPurse * 3;

      // Uncapped Player Bonus
      const uncappedBonus = uncapped >= 6 ? 60 : 0;

      const finalScore = playerStrength + squadBonus + budgetBonus + uncappedBonus;

      scores.push({ teamId: team.id, teamName: team.team_name, score: finalScore });
    }

    if (!scores.length) return;
    scores.sort((a, b) => b.score - a.score);
    const winnerScore = scores[0];

    setWinner({
      teamId: winnerScore.teamId,
      teamName: winnerScore.teamName,
      score: winnerScore.score,
      breakdown: scores.map((s) => ({
        teamName: s.teamName,
        score: s.score
      }))
    });
  }

  async function handleEndGame() {
    if (!room) return;
    try {
      await supabase
        .from("rooms")
        .update({ status: "finished", current_player_id: null, bid_end_time: null })
        .eq("id", room.id);
      await computeWinners({ ...room, status: "finished" });
    } catch (e) {
      console.error(e);
    }
  }

  function handleNewGame() {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(LOCAL_STORAGE_KEYS.SESSION);
    }
    router.push("/");
  }

  async function handleChangeTimer(seconds: number) {
    if (!room || mode === "spectator") return;
    try {
      const bidEnd = new Date(Date.now() + seconds * 1000).toISOString();
      await supabase
        .from("rooms")
        .update({
          timer_seconds: seconds,
          bid_end_time: room.current_player_id ? bidEnd : null
        })
        .eq("id", room.id);
    } catch (e) {
      console.error(e);
    }
  }

  function formatRemaining(ms: number | null) {
    if (ms === null) return "--";
    const clamped = Math.max(0, ms);
    const totalSeconds = Math.floor(clamped / 1000);
    const s = totalSeconds % 60;
    const m = Math.floor(totalSeconds / 60);
    return `${m.toString().padStart(2, "0")}:${s
      .toString()
      .padStart(2, "0")}`;
  }

  async function placeBid(increment: number) {
    if (!canBid || !room || !currentPlayer || !myTeam || placingBid) return;
    setError(null);
    setPlacingBid(true);
    try {
      const base = Number(room.current_bid ?? currentPlayer.base_price);
      const nextAmount = base + increment;
      if (nextAmount > Number(myTeam.purse_remaining)) {
        setError("Not enough purse remaining for this bid.");
        return;
      }

      const { error: bidErr } = await supabase.from("bids").insert({
        room_id: roomId,
        player_id: currentPlayer.id,
        team_id: myTeam.id,
        amount: nextAmount
      });

      if (bidErr) throw bidErr;

      // Reset timer and track current highest bid in the room.
      const bidEnd = new Date(
        Date.now() + currentRoomTimerSeconds(room) * 1000
      ).toISOString();

      await supabase
        .from("rooms")
        .update({
          current_bid: nextAmount,
          current_bid_team_id: myTeam.id,
          bid_end_time: bidEnd
        })
        .eq("id", roomId);
    } catch (e: any) {
      console.error(e);
      setError(e.message ?? "Failed to place bid.");
    } finally {
      setPlacingBid(false);
    }
  }

  if (!room) {
    return (
      <div className="flex items-center justify-center">
        <p className="text-sm text-slate-400">Loading auction…</p>
      </div>
    );
  }

  if (room.status === "finished" && !winner) {
    // Winner computation will kick in; keep UI minimal meanwhile.
    return (
      <div className="flex items-center justify-center">
        <p className="text-sm text-slate-400">
          Auction finished. Calculating winner…
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs">
        <div className="space-y-1">
          <p className="text-slate-300">
            Room: <span className="font-mono text-slate-100">{room.id}</span>
          </p>
          <p className="text-slate-400">
            Status:{" "}
            <span className="font-semibold text-emerald-400">
              {room.status.toUpperCase()}
            </span>
          </p>
        </div>
        <div className="flex flex-col items-end gap-2 text-right text-xs text-slate-400">
          <div className="flex flex-col items-end gap-1">
            <p>
              Mode:{" "}
              <span className="font-semibold text-slate-100">
                {mode === "spectator"
                  ? "Spectator"
                  : myTeam
                  ? `Owner of ${myTeam.team_name}`
                  : "Participant"}
              </span>
            </p>
            {myTeam && (
              <p>
                Purse remaining:{" "}
                <span className="font-semibold text-emerald-400">
                  {Number(myTeam.purse_remaining).toFixed(2)} Cr
                </span>
              </p>
            )}
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">Timer:</span>
              <div className="flex gap-1">
                {[5, 10, 15, room.timer_seconds].map((sec, idx) => (
                  <button
                    key={`${sec}-${idx}`}
                    type="button"
                    disabled={mode === "spectator"}
                    onClick={() => handleChangeTimer(sec)}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      room.timer_seconds === sec
                        ? "border-emerald-400 text-emerald-300"
                        : "border-slate-700 text-slate-300 hover:border-emerald-400"
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleEndGame}
              disabled={!room || room.status !== "live"}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-100 hover:border-rose-400 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              End game
            </button>
            <button
              type="button"
              onClick={handleNewGame}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-100 hover:border-emerald-400 hover:bg-slate-800"
            >
              New game
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)]">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/40 p-4">
          <header className="flex items-center justify-between text-xs">
            <div>
              <h2 className="text-sm font-semibold text-slate-50">
                Current player
              </h2>
              <p className="text-[11px] text-slate-400">
                Timer based on the shared server bid end time.
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wide text-slate-400">
                Time left
              </p>
              <p className="font-mono text-lg font-semibold text-emerald-400">
                {formatRemaining(remainingMs)}
              </p>
              {room.current_bid != null && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Current bid:{" "}
                  <span className="font-semibold text-emerald-300">
                    {Number(room.current_bid).toFixed(2)} Cr
                  </span>{" "}
                  · Leading:{" "}
                  <span className="font-medium text-slate-100">
                    {teams.find((t) => t.id === room.current_bid_team_id)
                      ?.team_name ?? "—"}
                  </span>
                </p>
              )}
            </div>
          </header>

          {currentPlayer ? (
            <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-50">
                    {currentPlayer.name}
                  </p>
                  <p className="text-[11px] uppercase tracking-wide text-slate-400">
                    {currentPlayer.role}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-400">Base price</p>
                  <p className="text-sm font-semibold text-amber-300">
                    {Number(currentPlayer.base_price).toFixed(2)} Cr
                  </p>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-800 pt-3">
                <p className="text-[11px] text-slate-400">Highest bid</p>
                {room.current_bid_team_id ? (
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-emerald-400">
                      {Number(room.current_bid ?? 0).toFixed(2)} Cr
                    </span>
                    <span className="text-slate-400">
                      By{" "}
                      <span className="font-medium text-slate-50">
                        {
                          teams.find((t) => t.id === room.current_bid_team_id)
                            ?.team_name
                        }
                      </span>
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    No bids yet. Base price applies.
                  </p>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-800 pt-3">
                <p className="text-[11px] text-slate-400">Your bid</p>
                <div className="flex flex-wrap gap-2">
                  {["0.25", "0.50", "1.00"].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      disabled={!canBid}
                      onClick={() => placeBid(Number(inc))}
                      className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-emerald-400 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      +{inc} Cr
                    </button>
                  ))}
                </div>
                {mySquadFull && (
                  <p className="text-[11px] text-amber-300">
                    Your squad is full. You can no longer bid.
                  </p>
                )}
                {mode === "spectator" && (
                  <p className="text-[11px] text-slate-400">
                    You are in spectator mode and cannot bid.
                  </p>
                )}
                {error && (
                  <p className="text-[11px] text-rose-400" role="alert">
                    {error}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Waiting for next player to load…
            </p>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-50">Teams</h2>
            <p className="text-[11px] text-slate-400">
              Live purse and squad overview
            </p>
          </header>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {teams.map((team) => {
              const playersForTeam = teamPlayers.filter(
                (tp) => tp.team_id === team.id
              );
              return (
                <div
                  key={team.id}
                  className={[
                    "space-y-2 rounded-lg border px-3 py-2",
                    team.id === controlledTeamId
                      ? "border-emerald-400 bg-emerald-500/5"
                      : "border-slate-800 bg-slate-900/60"
                  ].join(" ")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-50">
                        {team.team_name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Owner: {team.owner_name}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-slate-400">Purse</p>
                      <p className="text-xs font-semibold text-emerald-400">
                        {Number(team.purse_remaining).toFixed(2)} Cr
                      </p>
                      {room && (
                        <p className="text-[11px] text-slate-500">
                          Squad: {playersForTeam.length}/{room.squad_size}
                        </p>
                      )}
                    </div>
                  </div>
                  {playersForTeam.length ? (
                    <ul className="space-y-1 text-[11px] text-slate-300">
                      {playersForTeam.map((tp) => {
                        const player = playersById[tp.player_id];
                        return (
                          <li
                            key={tp.id}
                            className="flex items-center justify-between"
                          >
                            <span>{player ? player.name : "Player"}</span>
                            <span className="text-slate-400">
                              {Number(tp.price).toFixed(2)} Cr
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      No players bought yet.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {winner && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-4">
          <div className="max-w-md space-y-4 rounded-xl border border-emerald-500/40 bg-slate-950 p-6 text-xs shadow-lg">
            <h2 className="text-center text-lg font-semibold text-emerald-400">
              Auction Winner
            </h2>
            <p className="text-center text-sm text-slate-200">
              <span className="font-semibold">{winner.teamName}</span> wins the
              auction with a rating score of{" "}
              <span className="font-semibold">
                {winner.score.toFixed(1)}
              </span>
              .
            </p>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-300">
                Team scores
              </p>
              <ul className="space-y-1">
                {winner.breakdown.map((b) => (
                  <li
                    key={b.teamName}
                    className="flex items-center justify-between text-[11px] text-slate-300"
                  >
                    <span>{b.teamName}</span>
                    <span className="font-mono">
                      {b.score.toFixed(1)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleNewGame}
                className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400"
              >
                Back to home
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

