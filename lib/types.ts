export type RoomStatus = "waiting" | "live" | "finished";

export interface Room {
  id: string;
  name: string | null;
  status: RoomStatus;
  budget: number;
  squad_size: number;
  timer_seconds: number;
  current_player_id: string | null;
   current_bid?: number | null;
   current_bid_team_id?: string | null;
  bid_end_time: string | null;
  created_at: string;
}

export interface Team {
  id: string;
  room_id: string;
  team_name: string;
  owner_name: string;
  session_id: string;
  purse_remaining: number;
  created_at: string;
}

export interface Player {
  id: string;
  name: string;
  role: "BAT" | "BOWL" | "AR" | "WK";
  set_no?: number | null;
  set_code?: string | null;
  overall_rating?: number | null;
  country?: string | null;
  capped_status?: string | null;
  is_sold?: boolean | null;
  batting_rating: number;
  bowling_rating: number;
  fielding_rating: number;
  base_price: number;
}

export interface Bid {
  id: string;
  room_id: string;
  player_id: string;
  team_id: string;
  amount: number;
  created_at: string;
}

export interface TeamPlayer {
  id: string;
  team_id: string;
  player_id: string;
  price: number;
}

export const IPL_TEAMS = [
  "Chennai Super Kings",
  "Mumbai Indians",
  "Royal Challengers Bengaluru",
  "Kolkata Knight Riders",
  "Sunrisers Hyderabad",
  "Rajasthan Royals",
  "Delhi Capitals",
  "Punjab Kings",
  "Gujarat Titans",
  "Lucknow Super Giants"
] as const;

export type IplTeamName = (typeof IPL_TEAMS)[number];

export const LOCAL_STORAGE_KEYS = {
  PLAYER_NAME: "ipl-auction-name",
  SESSION: "ipl-auction-session"
} as const;

export interface LocalSession {
  roomId: string;
  teamId: string;
  teamName: string;
  sessionId: string;
}

