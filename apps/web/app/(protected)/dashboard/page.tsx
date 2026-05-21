'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { trpc } from '@/lib/trpc/shared'
import { ROUTES } from '@repo/shared'
import Link from 'next/link'

export default function DashboardPage() {
  const listQuery = trpc.speech.listMyTasks.useQuery({ limit: 20 })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">My practice history</h1>
        <Link href={ROUTES.speak} className="text-sm font-medium underline underline-offset-4">
          + New practice
        </Link>
      </div>

      {listQuery.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {listQuery.error && (
        <p className="text-destructive">Failed to load: {listQuery.error.message}</p>
      )}

      <div className="space-y-3">
        {listQuery.data?.items.map((t) => (
          <Card key={t.id}>
            <CardHeader>
              <CardTitle className="text-base">
                {t.transcript ?? <span className="text-muted-foreground">pending…</span>}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                {new Date(t.createdAt).toLocaleString()} · {t.language} ·{' '}
                <span
                  className={
                    t.status === 'succeeded'
                      ? 'text-emerald-600'
                      : t.status === 'failed'
                        ? 'text-destructive'
                        : ''
                  }
                >
                  {t.status}
                </span>
              </span>
              {t.score && (
                <span className="font-mono text-foreground">
                  A {t.score.accuracy} / F {t.score.fluency} / P {t.score.pronunciation}
                </span>
              )}
            </CardContent>
          </Card>
        ))}
        {listQuery.data && listQuery.data.items.length === 0 && (
          <p className="text-muted-foreground">No tasks yet. Try practicing now!</p>
        )}
      </div>
    </div>
  )
}
