import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "IPL Auction Simulator",
  description: "Simple multiplayer IPL auction simulator"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-50 antialiased">
        <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6">
          <header className="mb-6 flex items-center justify-between border-b border-slate-800 pb-4">
            <h1 className="text-lg font-semibold tracking-tight text-slate-50">
              IPL Auction Simulator
            </h1>
            <div className="flex flex-col items-end gap-1 text-xs text-slate-400">
              <span>No login · Local session only</span>
              <span className="text-[11px] text-slate-500">
                Made by <span className="font-medium text-slate-200">chay</span>
              </span>
            </div>
          </header>
          <main className="flex-1">{children}</main>
        </div>
      </body>
    </html>
  );
}

