import { createClient } from "@supabase/supabase-js";

// NOTE: For a real production app you should keep these in env vars.
// You asked to hard-code them here for this demo.
const supabaseUrl = "https://tikqpiuqfwkbwsbztvqu.supabase.co";
const supabaseAnonKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRpa3FwaXVxZndrYndzYnp0dnF1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NTAxNTIsImV4cCI6MjA4ODEyNjE1Mn0.2lnAhIDP8Er21XaeyKaNOGv5q_R4uf8gGGmz1wt0vOY";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false
  }
});
