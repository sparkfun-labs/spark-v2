/*
 * X, through twitterapi.io: the latest posts of a project account and of its team.
 * Billed per tweet returned, so each account is read once per run (20 posts a page).
 */

const BASE = 'https://api.twitterapi.io'

type RawTweet = {
  id: string
  url: string
  text: string
  createdAt: string
  likeCount: number
  retweetCount: number
  replyCount: number
  viewCount: number
  isReply: boolean
  retweeted_tweet: { author?: { userName: string } } | null
  quoted_tweet: unknown | null
}

export type Post = {
  id: string
  account: string
  url: string
  at: string
  text: string
  kind: 'post' | 'reply' | 'repost' | 'quote'
  likes: number
  views: number
}

export async function readAccount(key: string, account: string, since: number): Promise<Post[]> {
  const res = await fetch(`${BASE}/twitter/user/last_tweets?userName=${encodeURIComponent(account)}`, { headers: { 'X-API-Key': key } })
  if (!res.ok) {
    console.warn(`TwitterAPI ${res.status} on @${account}`)
    return []
  }
  const body = (await res.json()) as { data?: { tweets?: RawTweet[] } }
  return (body.data?.tweets ?? [])
    .map(
      (t): Post => ({
        id: t.id,
        account,
        url: t.url,
        at: new Date(t.createdAt).toISOString(),
        text: t.text,
        kind: t.retweeted_tweet ? 'repost' : t.isReply ? 'reply' : t.quoted_tweet ? 'quote' : 'post',
        likes: t.likeCount,
        views: t.viewCount,
      }),
    )
    .filter((p) => Date.parse(p.at) >= since)
}
