import { Activity, Coffee, Compass, Moon, Pill, Sun, Utensils } from 'lucide-react';
import { computeDailyShiftRates } from '../engine/circadian';
import { formatFractionalHour } from '../engine/timezone';
import type { ProtocolPlan } from '../engine/types';

interface ScienceViewProps {
  plan: ProtocolPlan;
  use24hClock: boolean;
}

export function ScienceView({ plan, use24hClock }: ScienceViewProps) {
  const rates = computeDailyShiftRates(plan.profile);
  const { direction, baseline, originAirport, destinationAirport } = plan;

  return (
    <section className="panel" aria-label="Personalized chronobiology brief">
      <div className="section-kicker">Personalized Chronobiology Model</div>
      <h2 className="display-heading">
        How Jetlag Terminator Solves {originAirport.city} → {destinationAirport.city}
      </h2>

      <p
        style={{
          color: 'var(--text-secondary)',
          fontSize: '0.93rem',
          lineHeight: 1.6,
          maxWidth: '72ch',
          marginTop: '10px',
        }}
      >
        {direction.rationale} Based on your habitual sleep (
        <span className="mono">{baseline.sleepDurationHours.toFixed(1)}h</span>) and{' '}
        <strong>{plan.profile.chronotype}</strong> chronotype, your baseline{' '}
        <strong>DLMO</strong> (Dim Light Melatonin Onset) is{' '}
        <span className="mono">{formatFractionalHour(baseline.dlmoOriginHour, use24hClock)}</span>{' '}
        and your <strong>CBTmin</strong> (Core Body Temperature Minimum) is{' '}
        <span className="mono">{formatFractionalHour(baseline.cbtMinOriginHour, use24hClock)}</span>{' '}
        ({originAirport.iata} time). Your estimated daily shift ceiling is{' '}
        <span className="mono">{rates.advanceRate}h/day</span> advancing vs{' '}
        <span className="mono">{rates.delayRate}h/day</span> delaying.
      </p>

      <div className="science-grid">
        <article className="science-card">
          <h3>
            <Sun size={17} color="var(--cue-seek-light)" />
            1. Light Phase Response Curve (PRC)
          </h3>
          <p>
            Retinal ipRGC melanopsin cells signal the suprachiasmatic nucleus (SCN). Bright light
            after your <strong>CBTmin</strong> shifts your clock earlier; light before{' '}
            <strong>CBTmin</strong> shifts it later. Pairing every Seek-Light cue with an opposing
            Avoid-Light shield prevents accidental antidromic shifting.
          </p>
        </article>

        <article className="science-card">
          <h3>
            <Compass size={17} color="#38bdf8" />
            2. Antidromic & Short-Trip Protection
          </h3>
          <p>
            Because the human intrinsic period averages ~24.2 hours, delaying westward is ~40%
            faster than advancing eastward. On +10h to +11h eastward routes (like NYC → Delhi or
            London → Sydney), Jetlag Terminator automatically routes you through a faster westward
            delay. For trips ≤ 60 hours, it recommends anchoring on home time.
          </p>
        </article>

        <article className="science-card">
          <h3>
            <Pill size={17} color="var(--cue-melatonin)" />
            3. Low-Dose Chronobiotic Melatonin
          </h3>
          <p>
            Contrary to supplement aisle norms, <strong>0.5 mg</strong> immediate-release melatonin
            shifts circadian phase just as effectively as 3–5 mg via MT1/MT2 receptors while
            avoiding morning grogginess and receptor desensitization (Burgess et al., 2010).
          </p>
        </article>

        <article className="science-card">
          <h3>
            <Utensils size={17} color="var(--cue-meal)" />
            4. Peripheral Meal & Fasting Clocks
          </h3>
          <p>
            Your liver, gut, and pancreas keep independent food-entrainable oscillators. A 12–14
            hour overnight/in-flight fast broken by a protein-rich{' '}
            <strong>Destination Breakfast Anchor</strong> aligns metabolic rhythms days faster than
            light alone.
          </p>
        </article>

        <article className="science-card">
          <h3>
            <Activity size={17} color="var(--cue-exercise)" />
            5. Exercise Phase-Response Timing
          </h3>
          <p>
            Human exercise PRC studies (Youngstedt et al., 2019) show morning/early-afternoon
            aerobic movement advances the pacemaker, while evening movement (finished ≥3.5h before
            sleep) delays it — giving you a non-pharmacological boost alongside daylight.
          </p>
        </article>

        <article className="science-card">
          <h3>
            <Coffee size={17} color="var(--cue-caffeine)" />
            6. Adenosine & Sleep Architecture
          </h3>
          <p>
            Caffeine masks fatigue by blocking adenosine receptors, with a ~5-hour plasma half-life.
            Jetlag Terminator delays your first dose ~60 min post-wake, enforces an{' '}
            <strong>{plan.profile.caffeineCutoffHours}-hour pre-sleep cutoff</strong>, and restricts
            naps to 20–25 min outside the evening wake-maintenance zone.
          </p>
        </article>

        <article className="science-card" style={{ gridColumn: '1 / -1' }}>
          <h3>
            <Moon size={17} color="var(--cue-sleep)" />
            Circadian-Adaptive Interface & Offline-First Privacy
          </h3>
          <p>
            Jetlag Terminator’s own UI adapts to your biology: bright warm-linen Solar clarity during
            light seeking, shifting automatically to ultra-low-melanopic Dusk Shield and Deep Night
            palettes when your protocol calls for darkness or sleep. All trips, chronotype settings,
            and recalibrations stay 100% local in your browser with free .ics calendar exports — no
            account or subscription required.
          </p>
        </article>
      </div>
    </section>
  );
}
