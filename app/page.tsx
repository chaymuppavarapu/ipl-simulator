"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { LOCAL_STORAGE_KEYS, Room } from "@/lib/types";

export default function HomePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [budget, setBudget] = useState(100);
  const [squadSize, setSquadSize] = useState(15);
  const [timerSeconds, setTimerSeconds] = useState(30);
  const [loadingCreate, setLoadingCreate] = useState(false);
  const [loadingJoin, setLoadingJoin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreateRoom() {
    setError(null);
    if (!name.trim()) {
      setError("Enter your name to create a room.");
      return;
    }
    setLoadingCreate(true);
    try {
      if (!supabase) {
        throw new Error("Supabase is not configured.");
      }

      const { data, error: dbError } = await supabase
        .from("rooms")
        .insert({
          name: `${name}'s Room`,
          status: "waiting",
          budget,
          squad_size: squadSize,
          timer_seconds: timerSeconds
        })
        .select()
        .single<Room>();

      if (dbError || !data) {
        throw dbError ?? new Error("Failed to create room");
      }

      if (typeof window !== "undefined") {
        window.localStorage.setItem(LOCAL_STORAGE_KEYS.PLAYER_NAME, name.trim());
      }

      router.push(`/room/${data.id}?name=${encodeURIComponent(name.trim())}`);
    } catch (e: any) {
      console.error(e);
      setError(e.message ?? "Could not create room.");
    } finally {
      setLoadingCreate(false);
    }
  }

  async function handleJoinRoom() {
    setError(null);
    if (!name.trim()) {
      setError("Enter your name to join a room.");
      return;
    }
    if (!roomCode.trim()) {
      setError("Enter a room code (UUID).");
      return;
    }

    setLoadingJoin(true);
    try {
      const { data, error: dbError } = await supabase
        .from("rooms")
        .select("*")
        .eq("id", roomCode.trim())
        .single<Room>();

      if (dbError || !data) {
        throw dbError ?? new Error("Room not found.");
      }

      if (typeof window !== "undefined") {
        window.localStorage.setItem(LOCAL_STORAGE_KEYS.PLAYER_NAME, name.trim());
      }

      router.push(`/room/${data.id}?name=${encodeURIComponent(name.trim())}`);
    } catch (e: any) {
      console.error(e);
      setError(e.message ?? "Could not join room.");
    } finally {
      setLoadingJoin(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/40 p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-50">
          Welcome to the IPL Auction Simulator
        </h2>
        <p className="text-xs text-slate-400">
          No sign-in, no accounts. Your identity is just your name + a local
          session in this browser.
        </p>

        <label className="space-y-1 text-xs">
          <span className="text-slate-300">Your name</span>
          <input
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            placeholder="e.g. Rohit"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div className="grid grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-300">Budget (Cr)</span>
            <input
              type="number"
              min={1}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value) || 0)}
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-300">Squad size</span>
            <input
              type="number"
              min={1}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm"
              value={squadSize}
              onChange={(e) => setSquadSize(Number(e.target.value) || 0)}
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-300">Timer (sec)</span>
            <input
              type="number"
              min={5}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm"
              value={timerSeconds}
              onChange={(e) => setTimerSeconds(Number(e.target.value) || 0)}
            />
          </label>
        </div>

        <button
          type="button"
          disabled={loadingCreate}
          onClick={handleCreateRoom}
          className="inline-flex w-full items-center justify-center rounded-md bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loadingCreate ? "Creating..." : "Create Room"}
        </button>
      </section>

      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/40 p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-50">Join room</h2>
        <label className="space-y-1 text-xs">
          <span className="text-slate-300">Room code (UUID)</span>
          <input
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            placeholder="Paste an existing room id"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={loadingJoin}
          onClick={handleJoinRoom}
          className="inline-flex w-full items-center justify-center rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loadingJoin ? "Joining..." : "Join Room"}
        </button>
        {error && (
          <p className="text-xs text-rose-400" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}

