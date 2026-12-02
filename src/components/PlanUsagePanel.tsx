import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Clock3, Crown, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Plan = 'free' | 'pro'

type Props = {
  userId: string | null
  refreshKey: number
  onUpgradeInfo: () => void
  onSignIn: () => void
}

export default function PlanUsagePanel({ userId, refreshKey, onSignIn }: Props) {
  const [plan, setPlan] = useState<Plan>('free')
  const [used, setUsed] = useState(0)
  const [limit, setLimit] = useState(5)
  const [resetAt, setResetAt] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [billingBusy, setBillingBusy] = useState(false)
  const [billingNotice, setBillingNotice] = useState('')
  const [localRefresh, setLocalRefresh] = useState(0)

  useEffect(() => {
    if (!supabase || !userId) return
    const params = new URLSearchParams(window.location.search)
    const reference = params.get('reference')
    if (!reference || params.get('payment') !== 'callback') return
    let active = true
    setBillingBusy(true)
    void supabase.functions.invoke('paystack-verify', { body: { reference } }).then(({ data, error }) => {
      if (!active) return
      if (error || data?.verified !== true) setBillingNotice(data?.error || 'Payment has not been confirmed yet. You can retry verification.')
      else { setBillingNotice('Payment verified. VOC-Engine Pro is now active for 30 days.'); setLocalRefresh(v => v + 1) }
      const cleanUrl = new URL(window.location.href)
      cleanUrl.searchParams.delete('payment'); cleanUrl.searchParams.delete('reference')
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash)
    }).catch(() => { if (active) setBillingNotice('Could not verify payment right now. Please try again.') })
      .finally(() => { if (active) setBillingBusy(false) })
    return () => { active = false }
  }, [userId])
  useEffect(() => {
    let active = true

    async function loadUsage() {
      if (!supabase || !userId) {
        setPlan('free')
        setUsed(0)
        setLimit(5)
        setResetAt('')
        setLoadError('')
        return
      }

      setLoading(true)
      setLoadError('')
      const now = new Date()
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)

      try {
        const [{ data: profile, error: profileError }, { count, error: usageError }] = await Promise.all([
          supabase.from('profiles').select('plan, pro_expires_at').eq('id', userId).maybeSingle(),
          supabase.from('generations').select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .gte('created_at', start.toISOString())
            .lt('created_at', end.toISOString())
            .in('status', ['queued', 'processing', 'completed']),
        ])
        if (profileError) throw profileError
        if (usageError) throw usageError
        const entitlementActive = profile?.plan === 'pro' && (!profile.pro_expires_at || new Date(profile.pro_expires_at).getTime() > Date.now())
        const currentPlan: Plan = entitlementActive ? 'pro' : 'free'
        if (!active) return
        setPlan(currentPlan)
        setLimit(currentPlan === 'pro' ? 50 : 5)
        setUsed(count ?? 0)
        setResetAt(end.toISOString())
      } catch {
        if (active) setLoadError('Usage details are temporarily unavailable.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadUsage()
    return () => { active = false }
  }, [userId, refreshKey, localRefresh])

  async function startCheckout() {
    if (!supabase) return setBillingNotice('Billing is not configured.')
    if (!userId) return onSignIn()
    setBillingBusy(true); setBillingNotice('')
    try {
      const { data, error } = await supabase.functions.invoke('paystack-initialize', { body: {} })
      if (error || typeof data?.authorization_url !== 'string' || !data.authorization_url.startsWith('https://checkout.paystack.com/')) throw new Error(data?.error || 'Could not start secure checkout.')
      window.location.assign(data.authorization_url)
    } catch (error) {
      setBillingNotice(error instanceof Error ? error.message : 'Could not start checkout.')
      setBillingBusy(false)
    }
  }
  const remaining = Math.max(limit - used, 0)
  const percentage = Math.min((used / limit) * 100, 100)
  const resetLabel = resetAt
    ? new Date(resetAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
    : 'Midnight UTC'

  return (
    <section className="plan-usage-panel" aria-label="Plan and daily generation usage">
      <div className="plan-usage-main">
        <div className="plan-usage-heading">
          <div>
            <div className="eyebrow"><span /> YOUR PLAN</div>
            <h2>{plan === 'pro' ? 'VOC-Engine Pro' : 'VOC-Engine Free'}</h2>
            <p>{userId ? 'Your daily instrumental generation allowance' : 'Sign in to track your daily generation allowance'}</p>
          </div>
          <span className={`plan-badge ${plan}`}>{plan.toUpperCase()}</span>
        </div>

        {userId ? (
          <>
            <div className="usage-numbers">
              <div><strong>{loading ? '—' : used}</strong><span>USED TODAY</span></div>
              <div><strong>{loading ? '—' : remaining}</strong><span>REMAINING</span></div>
              <div><strong>{limit}</strong><span>DAILY LIMIT</span></div>
            </div>
            <div className="usage-progress" role="progressbar" aria-label="Daily generations used" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}>
              <span style={{ width: loading ? '0%' : percentage + '%' }} />
            </div>
            <div className="usage-foot"><span><Clock3 size={13} /> Resets at {resetLabel}</span><span>{loading ? 'Updating…' : loadError || `${remaining} of ${limit} available`}</span></div>
          </>
        ) : (
          <button className="plan-signin-button" onClick={onSignIn}>Sign in to view usage <ArrowUpRight size={15} /></button>
        )}
        {loadError && userId && <p className="plan-error" role="status">{loadError}</p>}
      </div>

      <div className="plan-pro-card">
        <div className="pro-card-top"><span className="pro-icon"><Crown size={17} /></span><span className="plan-badge pro">PRO</span></div>
        <h3>{plan === 'pro' ? 'Your sound, with more room.' : 'More room for your sound.'}</h3>
        <p>₦3,000 for 30 days. Up to 50 generation jobs per day.</p>
        <ul>
          <li><Check size={13} /> Higher daily generation allowance</li>
          <li><Check size={13} /> Your melody-first workflow</li>
          <li><Sparkles size={13} /> More Pro benefits to be announced</li>
        </ul>
        {billingNotice && <p className="plan-error" role="status">{billingNotice}</p>}
        {plan === 'pro' ? <button className="pro-interest-button" disabled>Pro is active <Check size={14} /></button> : <button className="pro-interest-button" onClick={startCheckout} disabled={billingBusy}>{billingBusy ? 'Please wait…' : 'Upgrade to Pro'} <ArrowUpRight size={14} /></button>}
        <small>Manual renewal · Test checkout only. No live payments.</small>
      </div>
    </section>
  )
}
