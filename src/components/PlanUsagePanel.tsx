import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Clock3, Crown, Sparkles, AudioLines } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Plan = 'free' | 'echo' | 'sonar'
type Props = { userId: string | null; refreshKey: number; onUpgradeInfo: (plan?: 'echo' | 'sonar') => void; onSignIn: () => void }

const planMeta = {
  free: { name: 'VOC-Engine Free', limit: 5, price: '₦0', label: 'FREE' },
  echo: { name: 'VOC-Engine Echo', limit: 15, price: '₦1,800', label: 'ECHO' },
  sonar: { name: 'VOC-Engine Sonar', limit: 50, price: '₦3,000', label: 'SONAR' },
} as const

export default function PlanUsagePanel({ userId, refreshKey, onUpgradeInfo, onSignIn }: Props) {
  const [plan, setPlan] = useState<Plan>('free')
  const [used, setUsed] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const limit = planMeta[plan].limit

  useEffect(() => {
    let active = true
    async function loadUsage() {
      if (!supabase || !userId) { setPlan('free'); setUsed(0); setLoadError(''); return }
      setLoading(true); setLoadError('')
      const now = new Date()
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      const end = new Date(start.getTime() + 86400000)
      try {
        const [{ data: profile, error: profileError }, { count, error: usageError }] = await Promise.all([
          supabase.from('profiles').select('plan').eq('id', userId).maybeSingle(),
          supabase.from('generations').select('id', { count: 'exact', head: true }).eq('user_id', userId)
            .gte('created_at', start.toISOString()).lt('created_at', end.toISOString())
            .in('status', ['queued', 'processing', 'completed']),
        ])
        if (profileError) throw profileError
        if (usageError) throw usageError
        if (!active) return
        const current = profile?.plan === 'sonar' || profile?.plan === 'echo' ? profile.plan : 'free'
        setPlan(current); setUsed(count ?? 0)
      } catch { if (active) setLoadError('Usage details are temporarily unavailable.') }
      finally { if (active) setLoading(false) }
    }
    void loadUsage()
    return () => { active = false }
  }, [userId, refreshKey])

  const remaining = Math.max(limit - used, 0)
  const percentage = Math.min((used / limit) * 100, 100)
  return <section className={`plan-usage-panel tier-${plan}`} aria-label="Plan and daily generation usage">
    <div className="plan-usage-main">
      <div className="plan-usage-heading"><div><div className="eyebrow"><span/> YOUR PLAN</div><h2>{planMeta[plan].name}</h2><p>{userId ? 'Your daily instrumental generation allowance' : 'Sign in to track your generation allowance'}</p></div><span className={`plan-badge ${plan}`}>{planMeta[plan].label}</span></div>
      {userId ? <><div className="usage-numbers"><div><strong>{loading ? '—' : used}</strong><span>USED TODAY</span></div><div><strong>{loading ? '—' : remaining}</strong><span>REMAINING</span></div><div><strong>{limit}</strong><span>DAILY LIMIT</span></div></div><div className="usage-progress" role="progressbar" aria-label="Daily generations used" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used,limit)}><span style={{width:loading?'0%':percentage+'%'}}/></div><div className="usage-foot"><span><Clock3 size={13}/> Resets at midnight UTC</span><span>{loading?'Updating…':loadError||`${remaining} of ${limit} available`}</span></div></> : <button className="plan-signin-button" onClick={onSignIn}>Sign in to view usage <ArrowUpRight size={15}/></button>}
      {loadError && userId && <p className="plan-error" role="status">{loadError}</p>}
    </div>
    <div className="plan-tier-cards">
      <article className={`tier-card ${plan==='echo'?'current':''}`}><div className="tier-card-head"><span className="tier-icon"><Sparkles size={16}/></span><span className="plan-badge echo">ECHO</span></div><h3>VOC-Engine Echo</h3><strong>₦1,800 <small>/ month</small></strong><p>More room to experiment and shape your sound.</p><ul><li><Check size={13}/> 15 generations per day</li><li><Check size={13}/> Expanded genre library</li><li><Check size={13}/> VOC-Engine AI chat</li><li><Check size={13}/> Echo profile sound badge</li></ul><button onClick={()=>onUpgradeInfo('echo')}>{plan==='echo'?'Your current plan':'Choose Echo'} <ArrowUpRight size={14}/></button></article>
      <article className={`tier-card sonar ${plan==='sonar'?'current':''}`}><div className="tier-card-head"><span className="tier-icon"><Crown size={16}/></span><span className="plan-badge sonar">SONAR</span></div><h3>VOC-Engine Sonar</h3><strong>₦3,000 <small>/ month</small></strong><p>The full creative space for serious output.</p><ul><li><Check size={13}/> 50 generations per day</li><li><Check size={13}/> All available genres</li><li><Check size={13}/> VOC-Engine AI chat</li><li><Check size={13}/> Sonar profile sound badge</li><li><Check size={13}/> Premium motion themes</li></ul><button onClick={()=>onUpgradeInfo('sonar')}>{plan==='sonar'?'Your current plan':'Choose Sonar'} <ArrowUpRight size={14}/></button></article>
    </div>
    <p className="tier-note"><AudioLines size={13}/> Launch pricing. Prices may change as VOC-Engine grows. Checkout will be enabled once payment processing is configured.</p>
  </section>
}
