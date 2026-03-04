import React from "react";

interface AuctionRulesProps {
  onAcknowledge: () => void;
}

export default function AuctionRules({ onAcknowledge }: AuctionRulesProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 px-4 py-6">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/95 p-6 shadow-2xl">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">
              Auction Rules &amp; Scoring
            </h2>
            <p className="text-xs text-slate-400">
              Please read these rules carefully. You must confirm before
              continuing to the auction.
            </p>
          </div>
        </header>

        <div className="space-y-6 text-xs text-slate-200">
          {/* Auction Rules intro */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Auction Rules
            </h3>
            <p className="text-slate-300">
              Teams build their squads through a live IPL-style auction. All
              teams share the same player pool and budget. Bidding happens in
              turns with a global countdown timer for each player.
            </p>
          </section>

          {/* Squad Size */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Squad Size Rule
            </h3>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-slate-300">
                Each team must build a valid squad within the following limits:
              </p>
              <ul className="mt-2 space-y-1 text-slate-300">
                <li>
                  <span className="font-semibold">Minimum players:</span> 18
                </li>
                <li>
                  <span className="font-semibold">Maximum players:</span> 25
                </li>
              </ul>
              <p className="mt-2 text-slate-400">
                If a team has fewer than 18 or more than 25 players, the squad
                will be considered <span className="font-semibold">invalid</span>.
              </p>
            </div>
          </section>

          {/* Role composition */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Role Composition Rules
            </h3>
            <p className="text-slate-300">
              Each team must satisfy the following minimum and maximum players
              by role:
            </p>
            <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900/60">
              <table className="min-w-full border-collapse text-[11px]">
                <thead className="bg-slate-900/80">
                  <tr>
                    <th className="border-b border-slate-800 px-3 py-2 text-left font-medium text-slate-300">
                      Role
                    </th>
                    <th className="border-b border-slate-800 px-3 py-2 text-left font-medium text-slate-300">
                      Minimum
                    </th>
                    <th className="border-b border-slate-800 px-3 py-2 text-left font-medium text-slate-300">
                      Maximum
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="odd:bg-slate-900/40 even:bg-slate-900/20">
                    <td className="px-3 py-2 font-medium text-slate-100">
                      BAT (Batters)
                    </td>
                    <td className="px-3 py-2">7</td>
                    <td className="px-3 py-2">12</td>
                  </tr>
                  <tr className="odd:bg-slate-900/40 even:bg-slate-900/20">
                    <td className="px-3 py-2 font-medium text-slate-100">
                      BOWL (Bowlers)
                    </td>
                    <td className="px-3 py-2">6</td>
                    <td className="px-3 py-2">10</td>
                  </tr>
                  <tr className="odd:bg-slate-900/40 even:bg-slate-900/20">
                    <td className="px-3 py-2 font-medium text-slate-100">
                      AR (All-rounders)
                    </td>
                    <td className="px-3 py-2">3</td>
                    <td className="px-3 py-2">6</td>
                  </tr>
                  <tr className="odd:bg-slate-900/40 even:bg-slate-900/20">
                    <td className="px-3 py-2 font-medium text-slate-100">
                      WK (Wicketkeepers)
                    </td>
                    <td className="px-3 py-2">2</td>
                    <td className="px-3 py-2">4</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-slate-400">
              If a team does not satisfy these requirements, a{" "}
              <span className="font-semibold">score penalty</span> will be
              applied at the end.
            </p>
          </section>

          {/* Overseas rule */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Overseas Player Rule
            </h3>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-slate-300">
                Maximum overseas players allowed in a squad:
              </p>
              <p className="mt-1 text-sm font-semibold text-emerald-300">
                Maximum Overseas Players = 8
              </p>
              <p className="mt-2 text-slate-400">
                Players whose <span className="font-semibold">country</span> is
                not <span className="font-semibold">India</span> are considered
                overseas.
              </p>
            </div>
          </section>

          {/* Uncapped rule */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Uncapped Player Rule
            </h3>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-slate-300">
                To encourage talent scouting, each team should include:
              </p>
              <p className="mt-1 text-sm font-semibold text-emerald-300">
                Minimum Uncapped Players = 6
              </p>
              <p className="mt-2 text-slate-400">
                The column <span className="font-semibold">capped_status</span>{" "}
                in the database identifies whether a player is capped or
                uncapped.
              </p>
            </div>
          </section>

          {/* Budget rule */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Budget Rule
            </h3>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-slate-300">
                Each team starts the auction with:
              </p>
              <p className="mt-1 text-sm font-semibold text-emerald-300">
                Total Purse = 100 Cr
              </p>
              <p className="mt-2 text-slate-400">
                Teams must manage their budget and{" "}
                <span className="font-semibold">cannot exceed</span> the purse.
                Remaining purse at the end of the auction contributes to bonus
                points.
              </p>
            </div>
          </section>

          {/* Winner calculation */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">
              Winner Calculation
            </h3>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-slate-300">
                After the auction ends, each team receives a{" "}
                <span className="font-semibold">Final Team Score</span>.
              </p>
              <p className="mt-2 font-mono text-[11px] text-emerald-300">
                Final Team Score = Player Strength Score + Squad Balance Bonus +
                Budget Efficiency Bonus + Uncapped Player Bonus
              </p>

              <div className="mt-3 space-y-2">
                <div>
                  <p className="font-semibold text-slate-100">
                    Player Strength Score
                  </p>
                  <p className="text-slate-300">
                    Sum of <span className="font-semibold">overall_rating</span>{" "}
                    of all players in the squad.
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-slate-100">
                    Squad Balance Bonus
                  </p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-300">
                    <li>If the squad satisfies all role requirements: +150</li>
                    <li>If any role rule is violated: -150 penalty</li>
                  </ul>
                </div>

                <div>
                  <p className="font-semibold text-slate-100">
                    Budget Efficiency Bonus
                  </p>
                  <p className="text-slate-300">
                    Teams that save money receive bonus points:
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-emerald-300">
                    Budget Bonus = Remaining Purse × 3
                  </p>
                  <p className="mt-1 text-slate-400">
                    Example: Remaining purse = 5 Cr → Bonus = 15 points.
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-slate-100">
                    Uncapped Player Bonus
                  </p>
                  <p className="text-slate-300">
                    If the team has <span className="font-semibold">6 or more</span>{" "}
                    uncapped players: <span className="font-semibold">+60</span>{" "}
                    points.
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-slate-100">
                    Final Winner
                  </p>
                  <p className="text-slate-300">
                    The team with the{" "}
                    <span className="font-semibold">highest final score</span>{" "}
                    will be declared the winner.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onAcknowledge}
            className="inline-flex items-center justify-center rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-sm transition hover:bg-emerald-400"
          >
            I Understand the Rules
          </button>
        </div>
      </div>
    </div>
  );
}

