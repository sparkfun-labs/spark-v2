/** The projects the V1 follows. Add the 17 others here once the first reports are validated. */

export type Project = {
  slug: string // 01Resolved slug
  name: string
  ticker: string
  mint: string
  x: string // project account, without @
  team: string[] // X accounts of team members (affiliates), filled by hand
  telegram: string | null
}

export const PROJECTS: Project[] = [
  {
    slug: 'credible',
    name: 'Credible Finance',
    ticker: 'CRED',
    mint: 'CREDBHvVqREBCAxMihzr8D1nepHMr2gmQoZWpmgGmeta',
    x: 'crediblefin',
    team: [],
    telegram: 'crediblefinance',
  },
  {
    slug: 'umbra',
    name: 'Umbra',
    ticker: 'UMBRA',
    mint: 'PRVT6TB7uss3FrUd2D9xs2zqDBsa3GbMJMwCQsgmeta',
    x: 'UmbraPrivacy',
    team: [],
    telegram: null,
  },
  {
    slug: 'rip-cars',
    name: 'Rip Cars',
    ticker: 'CARS',
    mint: 'CARSsxWPkpQWvfyRBwfGMGvysJBHdHGfE46X5MNgmeta',
    x: 'ripcars',
    team: [],
    telegram: 'Rip_Cars',
  },
  {
    slug: 'metadao',
    name: 'MetaDAO',
    ticker: 'META',
    mint: 'METAwkXcqyXKy1AtsSgJ8JiUHwGCafnZL38n3vYmeta',
    x: 'MetaDAOProject',
    team: [],
    telegram: null,
  },
]
