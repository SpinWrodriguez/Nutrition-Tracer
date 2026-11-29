import { useState } from 'react';
import { Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, ReferenceLine, CartesianGrid,
  LineChart, Line,
} from 'recharts';
import { T, LABEL, NF, localDateISO, shiftISO } from '../constants.js';
import { ScreenTitle, RoundBtn, Segmented, Fold } from './ui.jsx';

const card = { background:T.surface, borderRadius:16, padding:'16px', marginBottom:10 };
const tooltipStyle = { borderRadius:10, border:'none', background:'var(--surface-2)', color:'var(--ink)', fontSize:12 };

const Cell = ({ label, value, unit, color }) => (
  <div style={{ background:T.surface2, borderRadius:12, padding:'10px 6px', textAlign:'center' }}>
    <div style={{ fontSize:10, color:T.muted, letterSpacing:0.6, textTransform:'uppercase', fontWeight:700, marginBottom:4 }}>{label}</div>
    <div style={{ ...NF, fontSize:19, fontWeight:800, color: color || T.ink, lineHeight:1 }}>
      {value} <span style={{ fontSize:11, color:T.muted, fontWeight:500 }}>{unit}</span>
    </div>
  </div>
);

function AvgRow({ label, value, goal, unit, over }) {
  const pct   = goal ? Math.min(100, Math.round((value / goal) * 100)) : null;
  const isOk  = over ? value <= goal : value >= goal;
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:8 }}>
      <div style={{ width:70, fontSize:12, color:T.muted, flexShrink:0 }}>{label}</div>
      <div style={{ flex:1, height:6, background:T.surface2, borderRadius:4, overflow:'hidden' }}>
        <div style={{ width:`${pct ?? 0}%`, height:'100%', borderRadius:4,
          background: isOk ? T.ok : T.over, transition:'width .4s ease' }} />
      </div>
      <div style={{ ...NF, fontSize:12, fontWeight:700, color: isOk ? T.ok : T.over, width:60, textAlign:'right', flexShrink:0 }}>
        {value}{unit} <span style={{ color:T.faint, fontWeight:400 }}>/ {goal}</span>
      </div>
    </div>
  );
}

export function ProgressTab({ weekLabel, prevWeek, nextWeek, weeklyDeficit, weeklyNutrition, weeklyAvg, wStats, weekData, allWeights, markers = [], splitAvg, goals, onAiSummary, onAiPlan }) {
  const isProtein = goals.focus === 'protein';
  const [weightFilter, setWeightFilter] = useState('week');

  // Trailing 7-day average for every logged date — the line to read the trend from.
  // Daily readings swing ±0.5 kg with water; the average is what the fat trend actually looks like.
  const avg7ByDate = (() => {
    const w = allWeights || [];
    const map = {};
    w.forEach((e, i) => {
      const from = shiftISO(e.date, -6);
      let s = 0, n = 0;
      for (let j = i; j >= 0 && w[j].date >= from; j--) { s += w[j].kg; n++; }
      map[e.date] = +(s / n).toFixed(2);
    });
    return map;
  })();

  const weightChartData = (() => {
    if (weightFilter === 'week') return weekData.map(d => ({ ...d, avg7: d.kg != null ? avg7ByDate[d.date] ?? null : null }));
    const weights = allWeights || [];
    if (weightFilter === 'month') {
      const cutoffStr = shiftISO(localDateISO(), -30); // local calendar date, never UTC
      return weights
        .filter(w => w.date >= cutoffStr)
        .map(w => {
          const d = new Date(w.date + 'T12:00:00');
          return { day: d.toLocaleDateString('en-US', { month:'short', day:'numeric' }), date: w.date, kg: w.kg, avg7: avg7ByDate[w.date] };
        });
    }
    // 'all' — group by month, average kg
    const byMonth = {};
    weights.forEach(w => {
      const key = w.date.slice(0, 7);
      if (!byMonth[key]) byMonth[key] = [];
      byMonth[key].push(w.kg);
    });
    return Object.entries(byMonth)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, kgs]) => {
        const d = new Date(key + '-15T12:00:00');
        return {
          day: d.toLocaleDateString('en-US', { month:'short', year:'2-digit' }),
          date: key,
          kg: +( kgs.reduce((s, k) => s + k, 0) / kgs.length ).toFixed(1),
        };
      });
  })();
  const hasWeight = weightChartData.some(d => d.kg !== null);
  // Axis labels as precise as the range needs: a week moves by tenths, so whole
  // tenths would print the same tick twice; the all-time view moves by kilos.
  const axisDecimals = (() => {
    const vals = weightChartData.flatMap(d => [d.kg, d.avg7]).filter(v => v != null);
    const span = vals.length ? Math.max(...vals) - Math.min(...vals) : 0;
    return span < 1 ? 2 : span < 5 ? 1 : 0;
  })();

  // Map each marker onto the x value ('day') of the chart point it belongs to.
  // week/month views: first point on or after the marker date; 'all' view: the point for its month.
  const markerLines = markers.flatMap(m => {
    const pt = weightFilter === 'all'
      ? weightChartData.find(p => p.date === m.date.slice(0, 7))
      : weightChartData.find(p => p.date >= m.date);
    return pt ? [{ x: pt.day, label: m.label, key: `${m.date}:${m.label}` }] : [];
  });

  const barData  = weeklyNutrition.map(d => ({
    day:     d.day,
    value:   isProtein ? d.eaten.p : d.eaten.k,
    goal:    isProtein ? goals.protein : goals.kcal,
  }));
  const barGoal   = isProtein ? goals.protein : goals.kcal;
  const barLabel  = isProtein ? 'Protein (g)' : 'Calories (kcal)';
  const barColor  = isProtein ? T.protein : T.kcal;

  // A marker (creatine start, new block…) inside the last 4 weeks means the scale is
  // carrying water that the trend line will misread as slower fat loss.
  const today = localDateISO();
  const recentMarker = markers.find(m => m.date >= shiftISO(today, -28) && m.date <= today);
  const wk = weeklyDeficit;
  const rate = wStats?.recentPerWk;
  const verdict = (() => {
    if (!wk) return null;
    const d = wk.avgDeficit;
    if (d < 0)   return { color:T.over, text:'Surplus this week. One or two big days usually explain it — check the weekend.' };
    if (d < 200) return { color:T.gold, text:'Thin deficit. Fat loss will be slow at this pace; weekends are usually where it leaks.' };
    if (d <= 700) return { color:T.ok, text:'On track. This pace loses about a third of a kilo a week. Keep doing this.' };
    return { color:T.gold, text:'Aggressive. Fine for a week, but watch recovery if you are lifting.' };
  })();

  const [aiResult,    setAiResult]    = useState(null);
  const [aiLoading,   setAiLoading]   = useState(false);
  const [aiErr,       setAiErr]       = useState(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planErr,     setPlanErr]     = useState(null);

  const handleSummary = async () => {
    setAiLoading(true); setAiErr(null); setAiResult(null);
    try { setAiResult(await onAiSummary()); }
    catch (e) { setAiErr(e.message || 'Failed'); }
    setAiLoading(false);
  };

  const handlePlan = async () => {
    setPlanLoading(true); setPlanErr(null);
    try { await onAiPlan(); }
    catch (e) { setPlanErr(e.message || 'Failed'); }
    setPlanLoading(false);
  };

  return (
    <div style={{ padding:'0 16px 8px' }}>
      <ScreenTitle title="Progress" sub={`${weekLabel}${weeklyAvg ? ` · ${weeklyAvg.days} day${weeklyAvg.days === 1 ? '' : 's'} logged` : ''}`}
        right={<>
          <RoundBtn onClick={prevWeek} label="Previous week"><ChevronLeft size={17} /></RoundBtn>
          <RoundBtn onClick={nextWeek} label="Next week"><ChevronRight size={17} /></RoundBtn>
        </>} />

      {/* this week: the deficit, from the old Coach tab */}
      <div style={card}>
        <div style={{ ...LABEL, marginBottom:10 }}>This week</div>
        {!wk ? (
          <div style={{ fontSize:13, color:T.muted }}>Log meals to see how the week is tracking.</div>
        ) : (
          <>
            <div style={{ display:'flex', alignItems:'flex-end', gap:8, marginBottom:4 }}>
              <span style={{ ...NF, fontSize:50, lineHeight:0.9, fontWeight:800, color: wk.avgDeficit < 0 ? T.over : T.kcal }}>
                {Math.abs(Math.round(wk.avgDeficit)).toLocaleString()}
              </span>
              <span style={{ fontSize:13, color:T.muted, paddingBottom:6 }}>
                kcal/day {wk.avgDeficit < 0 ? 'surplus' : 'deficit'}, average
              </span>
            </div>
            <div style={{ fontSize:12.5, color:T.muted, marginBottom:12 }}>
              ≈ <b style={{ color:T.ink }}>{Math.abs(wk.paceKgWk).toFixed(2)} kg/wk</b> pace · {wk.days} day{wk.days === 1 ? '' : 's'} logged
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:6 }}>
              <Cell label="Eaten / day" value={wk.avgEaten.toLocaleString()} unit="kcal" />
              <Cell label="Activity / day" value={wk.avgEx.toLocaleString()} unit="kcal" />
              <Cell label="Target" value={goals.kcal.toLocaleString()} unit="kcal" color={wk.avgEaten > goals.kcal ? T.over : T.ink} />
            </div>
            {verdict && (
              <div style={{ fontSize:13, color:T.ink, marginTop:12, lineHeight:1.5, paddingLeft:10, borderLeft:`3px solid ${verdict.color}` }}>
                {verdict.text}
              </div>
            )}
            <div style={{ marginTop:12, paddingTop:10, borderTop:`1px solid ${T.border}`, fontSize:12, color:T.muted, lineHeight:1.55 }}>
              {rate != null ? (
                <>
                  Scale, 7-day average: <b style={{ color: rate < 0 ? T.ok : rate > 0 ? T.over : T.ink }}>{rate > 0 ? '+' : ''}{rate.toFixed(2)} kg/wk</b> over the last 4 weeks.
                  {recentMarker && (
                    <> <b style={{ color:T.gold }}>"{recentMarker.label}"</b> ({new Date(recentMarker.date + 'T12:00:00').toLocaleDateString('en-AU', { day:'numeric', month:'short' })}) sits inside that window, so the scale is holding water and under-reads fat loss. Judge by the deficit above until it clears.</>
                  )}
                </>
              ) : (
                <>Log weight daily for four weeks and the scale trend will appear here.</>
              )}
            </div>
          </>
        )}
      </div>

      {/* weekly avg */}
      <div style={card}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12 }}>
          <div style={LABEL}>Weekly averages</div>
          {weeklyAvg && <div style={{ fontSize:11, color:T.faint }}>{weeklyAvg.days} day{weeklyAvg.days > 1 ? 's' : ''} logged</div>}
        </div>
        {!weeklyAvg ? (
          <p style={{ fontSize:13, color:T.muted, textAlign:'center', padding:'8px 0' }}>Log meals to see weekly averages.</p>
        ) : (
          <>
            {isProtein ? (
              <>
                <AvgRow label="Protein"  value={weeklyAvg.p} goal={goals.protein} unit="g"    over={false} />
                <AvgRow label="Calories" value={weeklyAvg.k} goal={goals.kcal}    unit=" kcal" over={true}  />
              </>
            ) : (
              <>
                <AvgRow label="Calories" value={weeklyAvg.k} goal={goals.kcal}    unit=" kcal" over={true}  />
                <AvgRow label="Protein"  value={weeklyAvg.p} goal={goals.protein} unit="g"    over={false} />
              </>
            )}
            <AvgRow label="Carbs" value={weeklyAvg.c} goal={goals.carbs} unit="g" over={true}  />
            <AvgRow label="Fat"   value={weeklyAvg.f} goal={goals.fat}   unit="g" over={true}  />
            {weeklyAvg.kPlusMinus > 0 && (
              <div style={{ fontSize:11, color:T.gold, marginTop:4 }}>
                ±{weeklyAvg.kPlusMinus} kcal/day uncertainty from {weeklyAvg.estItems} eyeballed meal{weeklyAvg.estItems === 1 ? '' : 's'} this week. Weighed meals are within a few percent.
              </div>
            )}
          </>
        )}
        {splitAvg && (splitAvg.weekday != null || splitAvg.weekend != null) && (
          <div style={{ display:'flex', gap:8, marginTop:12 }}>
            {[
              { label:'Weekdays', v: splitAvg.weekday, n: splitAvg.weekdayDays },
              { label:'Weekends', v: splitAvg.weekend, n: splitAvg.weekendDays },
            ].map(({ label, v, n }) => {
              const other = label === 'Weekdays' ? splitAvg.weekend : splitAvg.weekday;
              const hot = v != null && other != null && v > other + 150;
              return (
                <div key={label} style={{ flex:1, background:T.surface2, borderRadius:12, padding:'8px 10px' }}>
                  <div style={{ fontSize:10, color:T.muted, letterSpacing:0.6, textTransform:'uppercase', fontWeight:700 }}>{label} · 4 wks</div>
                  <div style={{ ...NF, fontSize:18, fontWeight:700, color: hot ? T.over : T.ink, lineHeight:1.2 }}>
                    {v == null ? '—' : v.toLocaleString()} <span style={{ fontSize:11, color:T.faint, fontWeight:400 }}>kcal · {n} day{n === 1 ? '' : 's'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* daily bar chart */}
      <div style={{ ...card, padding:'16px 8px 12px 0' }}>
        <div style={{ ...LABEL, paddingLeft:16, marginBottom:8 }}>
          {barLabel} this week
        </div>
        <div style={{ width:'100%', height:180 }}>
          <ResponsiveContainer>
            <BarChart data={barData} margin={{ top:4, right:16, bottom:2, left:0 }}>
              <CartesianGrid stroke={T.border} vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize:10, fill:T.muted }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize:10, fill:T.muted }} axisLine={false} tickLine={false} width={40} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill:'var(--surface-2)' }}
                formatter={v => [`${v} ${isProtein ? 'g' : 'kcal'}`, isProtein ? 'Protein' : 'Calories']} />
              <ReferenceLine y={barGoal} stroke={T.muted} strokeDasharray="4 3" strokeWidth={1.5} />
              <Bar dataKey="value" fill={barColor} radius={[5,5,0,0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* weight chart */}
      <div style={{ ...card, padding:'16px 8px 12px 0' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', paddingLeft:16, paddingRight:12, marginBottom:8 }}>
          <div style={LABEL}>Weight trend</div>
          <Segmented small value={weightFilter} onChange={setWeightFilter}
            options={[['week','Week'],['month','Month'],['all','All']]} />
        </div>
        {hasWeight && wStats?.avg7 != null && (
          <div style={{ paddingLeft:16, marginBottom:4, display:'flex', alignItems:'baseline', gap:6 }}>
            <span style={{ ...NF, fontSize:30, fontWeight:800, color:T.weight, lineHeight:1 }}>{wStats.avg7.toFixed(1)}</span>
            <span style={{ fontSize:12, color:T.muted }}>kg, 7-day average</span>
          </div>
        )}
        {hasWeight && wStats && (
          <div style={{ display:'flex', alignItems:'center', gap:12, paddingLeft:16, paddingRight:12, marginBottom:6, fontSize:11, color:T.muted, flexWrap:'wrap' }}>
            {weightFilter !== 'all' && (
              <>
                <span style={{ display:'flex', alignItems:'center', gap:4 }}><span style={{ width:14, height:3, background:T.weight, borderRadius:2, display:'inline-block' }} /> 7-day avg{wStats.avg7 != null ? ` ${wStats.avg7.toFixed(1)} kg` : ''}</span>
                <span style={{ display:'flex', alignItems:'center', gap:4 }}><span style={{ width:6, height:6, background:T.faint, borderRadius:'50%', display:'inline-block' }} /> daily</span>
              </>
            )}
            {wStats.recentPerWk != null && (
              <span style={{ marginLeft:'auto', ...NF, fontWeight:700, color: wStats.recentPerWk < 0 ? T.ok : wStats.recentPerWk > 0 ? T.over : T.muted }}>
                {wStats.recentPerWk > 0 ? '+' : ''}{wStats.recentPerWk.toFixed(2)} kg/wk <span style={{ fontWeight:400, color:T.faint }}>last 4 wks</span>
              </span>
            )}
          </div>
        )}
        {!hasWeight ? (
          <p style={{ padding:'20px 16px', textAlign:'center', color:T.muted, fontSize:13 }}>
            Log your weight in Settings to build the trend.
          </p>
        ) : (
          <div style={{ width:'100%', height:180 }}>
            <ResponsiveContainer>
              <LineChart data={weightChartData} margin={{ top:4, right:16, bottom:2, left:0 }}>
                <CartesianGrid stroke={T.border} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize:10, fill:T.muted }} axisLine={false} tickLine={false} />
                <YAxis domain={['auto','auto']} tick={{ fontSize:10, fill:T.muted }} axisLine={false} tickLine={false} width={40}
                  tickFormatter={v => v.toFixed(axisDecimals)} />
                <Tooltip contentStyle={tooltipStyle}
                  formatter={(v, name) => v == null ? ['—', name === 'avg7' ? '7-day avg' : 'Weight'] : [`${v} kg`, name === 'avg7' ? '7-day avg' : 'Weight']} />
                {markerLines.map(m => (
                  <ReferenceLine key={m.key} x={m.x} stroke={T.gold} strokeDasharray="3 3" strokeWidth={1.5}
                    label={{ value: m.label, position:'insideTopLeft', fontSize:9, fill:T.gold, fontWeight:600 }} />
                ))}
                {weightFilter === 'all' ? (
                  <Line type="monotone" dataKey="kg" stroke={T.weight} strokeWidth={2.5}
                    dot={{ r:3, fill:T.weight, strokeWidth:0 }} activeDot={{ r:5 }} connectNulls={false} />
                ) : (
                  <>
                    <Line type="monotone" dataKey="kg" stroke={T.faint} strokeWidth={1.5}
                      dot={{ r:2.5, fill:T.faint, strokeWidth:0 }} activeDot={{ r:4 }} connectNulls={false} />
                    <Line type="monotone" dataKey="avg7" stroke={T.weight} strokeWidth={2.75}
                      dot={false} activeDot={{ r:5, fill:T.weight }} connectNulls />
                  </>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* AI insights */}
      <div style={card}>
        <div style={{ ...LABEL, marginBottom:12 }}>AI insights</div>
        <div style={{ display:'flex', gap:8, marginBottom:12 }}>
          <button onClick={handleSummary} disabled={aiLoading}
            style={{ flex:1, padding:'11px 0', borderRadius:99, border:'none',
              background: aiLoading ? T.surface2 : T.accent, color: aiLoading ? T.muted : T.accentInk,
              fontSize:13, fontWeight:600, cursor: aiLoading ? 'default' : 'pointer',
              display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
            <Sparkles size={14} /> {aiLoading ? 'Thinking…' : 'Summarise week'}
          </button>
          <button onClick={handlePlan} disabled={planLoading}
            style={{ flex:1, padding:'11px 0', borderRadius:99, border:'none',
              background:T.surface2, color: planLoading ? T.faint : T.ink,
              fontSize:13, fontWeight:600, cursor: planLoading ? 'default' : 'pointer',
              display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
            <Sparkles size={14} /> {planLoading ? 'Generating…' : 'Generate plan'}
          </button>
        </div>
        {aiErr   && <p style={{ fontSize:12, color:T.over, marginBottom:10 }}>{aiErr}</p>}
        {planErr && <p style={{ fontSize:12, color:T.over, marginBottom:10 }}>{planErr}</p>}
        {aiResult && (
          <div style={{ fontSize:13, color:T.ink }}>
            <p style={{ marginBottom:10, lineHeight:1.5 }}>{aiResult.summary}</p>
            {aiResult.wins?.length > 0 && (
              <div style={{ marginBottom:8 }}>
                <div style={{ fontWeight:600, color:T.ok, marginBottom:4 }}>Wins</div>
                {aiResult.wins.map((w, i) => <div key={i} style={{ marginBottom:3 }}>• {w}</div>)}
              </div>
            )}
            {aiResult.improvements?.length > 0 && (
              <div style={{ marginBottom:8 }}>
                <div style={{ fontWeight:600, color:T.gold, marginBottom:4 }}>To improve</div>
                {aiResult.improvements.map((w, i) => <div key={i} style={{ marginBottom:3 }}>• {w}</div>)}
              </div>
            )}
            {aiResult.tip && (
              <div style={{ background:T.surface2, borderRadius:12, padding:'10px 12px', fontSize:12.5, color:T.ink, marginTop:8 }}>
                <b>Tip:</b> {aiResult.tip}
              </div>
            )}
          </div>
        )}
      </div>

      <Fold id="reading-scale" title="Reading the scale" sub="Why a daily reading can jump a kilo without any fat changing.">
        {[
          ['Water and glycogen', 'A high-carb or salty day holds 0.5–2 kg of water for a day or two. Big golf-weekend dinners do this every week.'],
          ['Creatine', 'Pulls about a kilo of water into muscle in the first weeks and keeps it there while you take it. Compare against the weight after it settled, not before.'],
          ['Training', 'A hard session inflames muscle and holds water for 24–72 hours. A sign of work done, not fat gained.'],
          ['The whoosh', 'Fat loss often shows up as a flat fortnight then a sudden drop. Your log has done this twice already. Judge by the 7-day average over four weeks.'],
        ].map(([h, body]) => (
          <div key={h} style={{ marginBottom:10 }}>
            <div style={{ fontSize:13.5, fontWeight:700, color:T.ink, marginBottom:2 }}>{h}</div>
            <div style={{ fontSize:13, color:T.muted, lineHeight:1.5 }}>{body}</div>
          </div>
        ))}
        <div style={{ fontSize:11.5, color:T.muted, lineHeight:1.5, marginTop:6 }}>
          1 kg of fat ≈ 7,700 kcal. Your daily burn setting lives in Settings → Goals, with a check against your own scale data.
        </div>
      </Fold>
    </div>
  );
}
