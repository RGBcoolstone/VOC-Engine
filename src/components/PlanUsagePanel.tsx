import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Clock3, Crown, Sparkles, Waves } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Plan = 'free' | 'echo' | 'sonar'
type Props = {
  userId: string | null
  refreshKey: number
  isFounder?: boolean
  onUpgradeInfo: (plan?: 'echo' | 'sonar') => void
  onSignIn: () => void
}
const plans = {
  free: { name: 'VOC-Engine Free', limit: 5, period: 'daily' },
  echo: { name: 'VOC-Engine Echo', limit: 15, period: 'monthly' },
  sonar: { name: 'VOC-Engine Sonar', limit: 50, period: 'monthly' },
} as const

export default function PlanUsagePanel({ userId, refreshKey, isFounder = false, onUpgradeInfo, onSignIn }: Props) {
  const [plan, setPlan] = useState<Plan>('free')
  const [used, setUsed] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      if (!supabase || !userId) {
        setPlan('free')
        setUsed(0)
        setError('')
        return
      }
      setLoading(true)
      setError('')
      try {
        const { data: profile, error: profileError } = await supabase
          .from('profiles').select('plan').eq('id', userId).maybeSingle()
        if (profileError) throw profileError
        const resolvedPlan: Plan = isFounder
          ? 'sonar'
          : (['free', 'echo', 'sonar'].includes(profile?.plan) ? profile?.plan : 'free') as Plan
        const now = new Date()
        const periodStart = resolvedPlan === 'free'
          ? now.toISOString().slice(0, 10)
          : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10)
        const quotaColumn = resolvedPlan === 'free' ? 'quota_day' : 'quota_month'
        const { count, error: usageError } = await supabase
          .from('generations')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq(quotaColumn, periodStart)
          .in('status', ['queued', 'processing', 'completed'])
        if (usageError) throw usageError
        if (!active) return
        setPlan(resolvedPlan)
        setUsed(count || 0)
      } catch {
        if (active) setError('Usage details are temporarily unavailable.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [userId, refreshKey, isFounder])

  const info = plans[plan]
  const remaining = Math.max(0, info.limit - used)
  const pct = Math.min(100, used / info.limit * 100)
  const periodLabel = info.period === 'monthly' ? 'MONTHLY LIMIT' : 'DAILY LIMIT'
  const resetLabel = info.period === 'monthly' ? 'Resets on the 1st of each month (UTC)' : 'Resets at midnight UTC'

  return (
    <section className="plan-usage-panel" aria-label="Plan and generation usage">
      <div className="plan-usage-main">
        <div className="plan-usage-heading">
          <div>
            <div className="eyebrow"><span /> YOUR PLAN</div>
            <h2>{isFounder ? 'VOC-Engine Founder' : info.name}</h2>
            <p>{userId ? `Your ${info.period} instrumental generation allowance` : 'Sign in to track your generation allowance'}</p>
          </div>
          <span className={`plan-badge ${isFounder ? 'sonar' : plan}`}>{isFounder ? 'FOUNDER' : plan.toUpperCase()}</span>
        </div>
        {userId ? <>
          <div className="usage-numbers">
            <div><strong>{loading ? '—' : used}</strong><span>USED THIS {info.period.toUpperCase()}</span></div>
            <div><strong>{isFounder ? '∞' : loading ? '—' : remaining}</strong><span>REMAINING</span></div>
            <div><strong>{isFounder ? '∞' : info.limit}</strong><span>{periodLabel}</span></div>
          </div>
          <div className="usage-progress"><span style={{ width: loading ? '0%' : pct + '%' }} /></div>
          <div className="usage-foot">
            <span><Clock3 size={13} /> {resetLabel}</span>
            <span>{error || (isFounder ? 'Unlimited founder access' : `${remaining} of ${info.limit} available`)}</span>
          </div>
        </> : <button className="plan-signin-button" onClick={onSignIn}>Sign in to view usage <ArrowUpRight size={15} /></button>}
      </div>
      {!isFounder && <div className="plan-pro-card">
        <div className="pro-card-top"><span className="pro-icon"><Crown size={17} /></span><span className="plan-badge sonar">UPGRADE</span></div>
        <h3>Choose your sound level.</h3>
        <p>More generations, expanded genre access and the members-only VOC chat.</p>
        <ul>
          <li><Check size={13} /> Echo · 15 beats · ₦1,800/month</li>
          <li><Check size={13} /> Sonar · 50 beats · ₦3,000/month</li>
          <li><Waves size={13} /> Premium profile sound identity</li>
          <li><Sparkles size={13} /> Members-only VOC chatbot</li>
        </ul>
        <div className="plan-upgrade-actions">
          <button className="pro-interest-button" onClick={() => onUpgradeInfo('echo')}>Get Echo <ArrowUpRight size={14} /></button>
          <button className="pro-interest-button sonar-button" onClick={() => onUpgradeInfo('sonar')}>Get Sonar <ArrowUpRight size={14} /></button>
        </div>
        <small>Secure checkout powered by Paystack. Monthly billing.</small>
      </div>}
    </section>
  )
}
