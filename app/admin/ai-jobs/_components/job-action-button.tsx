'use client'

import { useTransition } from 'react'
import { reEnqueueJob, markJobFailed } from '../_actions'

interface Props {
  jobId: string
  action: 'reenqueue' | 'markFailed'
  label: string
}

export default function JobActionButton({ jobId, action, label }: Props) {
  const [isPending, startTransition] = useTransition()

  function handleClick() {
    startTransition(async () => {
      if (action === 'reenqueue') {
        await reEnqueueJob(jobId)
      } else {
        await markJobFailed(jobId)
      }
    })
  }

  const baseClass =
    'px-2 py-1 rounded text-xs font-medium border transition-colors disabled:opacity-50'
  const colorClass =
    action === 'reenqueue'
      ? 'border-blue-300 text-blue-700 hover:bg-blue-50'
      : 'border-red-300 text-red-700 hover:bg-red-50'

  return (
    <button
      onClick={handleClick}
      disabled={isPending}
      className={`${baseClass} ${colorClass}`}
    >
      {isPending ? '…' : label}
    </button>
  )
}
