# Spark

The website of [Spark](https://justspark.fun): ideas get funded, idea coins get launched, builders compete, and the market decides.

Ideas launch as ownership coins: the first Season 2 raises ran on [Futardio](https://www.futard.io) (the MetaDAO launchpad), new ones run on Backable. People fund a raise from this site, then every builder proposal is settled by a futarchy decision market, which anyone can trade here.

## What the site does on-chain

Everything below is read from Solana mainnet, or signed in the visitor's own wallet. There is no backend database.

- **Funding a raise** — the MetaDAO launchpad `fund` instruction ([src/lib/futardio.ts](src/lib/futardio.ts)). Raise state, committed amount, investors and end time come from the launch account.
- **Proposals** — each DAO is scanned for its proposals, and the title is read from the memo of the Squads transaction that created it ([src/lib/daoProposals.ts](src/lib/daoProposals.ts)).
- **Trading pass / fail markets** — USDC or tokens are split into conditional tokens, then swapped on the futarchy AMM, with merge and redeem to exit ([src/lib/proposalMarket.ts](src/lib/proposalMarket.ts)).
- **Price history** — rebuilt from the futarchy events of each proposal's transactions and drawn as an SVG chart, with no charting library ([src/lib/proposalHistory.ts](src/lib/proposalHistory.ts), [src/components/PriceChart.tsx](src/components/PriceChart.tsx)).
- **Token price** — live from the Jupiter Price API, called from the browser in one batched request ([src/lib/useTokenMarket.ts](src/lib/useTokenMarket.ts)). All-time highs and prices of illiquid tokens come from snapshots in the idea data.

Editorial content (idea descriptions, Season 1 results, partners) lives in [src/data/ideas.ts](src/data/ideas.ts).

## Stack

React 19, TypeScript, Vite, Tailwind v4, react-router, Solana wallet adapter and Anchor. Hosted on Cloudflare Pages, with a Pages Function for the RPC proxy.

## Running it locally

```bash
npm install
npm run dev
```

The site calls Solana through `/api/rpc`, a proxy that keeps the RPC key server-side. Copy `.env.example` to `.env.local` and set your own endpoint:

```
HELIUS_RPC_URL=https://mainnet.helius-rpc.com/?api-key=YOUR_KEY
```

Without it, the dev proxy falls back to a public RPC, which rate limits quickly. The variable has no `VITE_` prefix on purpose: it is never bundled into the client.

Other scripts:

```bash
npm run build      # typecheck and build to dist/
npm run preview    # serve the built site
```

## Deploying

[justspark.fun](https://justspark.fun) is the Cloudflare Pages project `justspark`, connected to this repository: every push to `main` builds and deploys the site, Pages Functions included. There is nothing to run by hand; follow the build in the Cloudflare dashboard or with:

```bash
npx wrangler pages deployment list --project-name justspark
```

The secrets live on that project, set once and never committed:

```bash
npx wrangler pages secret put HELIUS_RPC_URL --project-name justspark
npx wrangler pages secret put RESOLVED_API_KEY --project-name justspark   # optional: ownership coins in Wrapped
npx wrangler pages secret put COINGECKO_API_KEY --project-name justspark  # optional, Demo key: trade charts in Wrapped
npx wrangler pages secret put FAIRSCALE_API_KEY --project-name justspark  # optional: FairScore in Wrapped
```

`wrangler pages deploy dist --project-name spark-v2` only updates the separate `spark-v2.pages.dev` project, not justspark.fun.

## Security notes

- The RPC proxy only forwards an allowlist of methods, restricts `getProgramAccounts` to the two MetaDAO programs, and checks the request origin ([functions/api/rpc.ts](functions/api/rpc.ts)).
- The site never holds funds or keys: every transaction is signed in the visitor's wallet and executed by MetaDAO's on-chain programs.
