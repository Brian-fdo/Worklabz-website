import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Send, AlertCircle } from 'lucide-react';

/**
 * The discovery form, on our own domain.
 *
 * Built instead of a Google Form so a prospective customer meets Worklabs
 * rather than a Google sign-in page, and so the questions can be specific to
 * the business they are in rather than generic.
 *
 * Posts to /api/discovery, which emails the answers to the enquiry mailbox
 * with Reply-To set to whoever filled it in. Nothing is stored here.
 */

type Field =
  | { kind: 'text'; key: string; label: string; note?: string; required?: boolean; type?: string }
  | { kind: 'long'; key: string; label: string; note?: string; rows?: number }
  | { kind: 'one'; key: string; label: string; note?: string; options: string[] }
  | { kind: 'many'; key: string; label: string; note?: string; options: string[] };

type Section = { title: string; blurb?: string; fields: Field[] };

const SECTIONS: Section[] = [
  {
    title: 'You and the business',
    fields: [
      { kind: 'text', key: 'name', label: 'Your name and role', required: true },
      { kind: 'text', key: 'email', label: 'Email address', required: true, type: 'email' },
      { kind: 'text', key: 'company', label: 'Business name and website' },
      {
        kind: 'many',
        key: 'sector',
        label: 'Which best describes what you do?',
        options: [
          'Residential sales',
          'Residential lettings',
          'Property management',
          'Commercial property',
          'New developments',
          'Investment and portfolio',
          'Short-term and holiday lets',
          'Something else',
        ],
      },
      { kind: 'one', key: 'teamSize', label: 'How many people are in the team?', options: ['Just me', '2 – 5', '6 – 15', '16 – 50', 'More than 50'] },
      { kind: 'one', key: 'portfolio', label: 'Roughly how many properties at any one time?', options: ['Under 20', '20 – 50', '50 – 150', '150 – 500', 'More than 500'] },
      { kind: 'text', key: 'areas', label: 'Which areas or markets do you cover?' },
      { kind: 'long', key: 'normalDay', label: 'In a sentence or two, what does a normal working day look like?' },
    ],
  },
  {
    title: 'How enquiries reach you',
    fields: [
      {
        kind: 'many',
        key: 'leadSources',
        label: 'Where do new enquiries come from?',
        options: ['Property portals', 'Your own website', 'Phone calls', 'WhatsApp or text', 'Social media', 'Email', 'Walk-ins', 'Referrals'],
      },
      {
        kind: 'one',
        key: 'responseTime',
        label: 'How quickly does a new enquiry usually get a reply?',
        options: ['Within a few minutes', 'Within the hour', 'Same day', 'Next working day', 'Honestly — sometimes not at all'],
      },
      {
        kind: 'one',
        key: 'afterHours',
        label: 'What happens to enquiries in the evening or at the weekend?',
        options: ['Someone answers them', 'They wait until the next working day', 'An auto-reply goes out', 'Nothing happens'],
      },
      { kind: 'one', key: 'volume', label: 'Roughly how many enquiries in a typical week?', options: ['Under 10', '10 – 30', '30 – 100', 'More than 100', 'No idea'] },
    ],
  },
  {
    title: 'The systems you use today',
    fields: [
      {
        kind: 'many',
        key: 'systems',
        label: 'What keeps track of properties, applicants and contacts?',
        options: ['A dedicated property CRM', 'A general CRM', 'Spreadsheets', 'Email folders', 'Paper and memory', 'Nothing formal'],
      },
      { kind: 'text', key: 'systemNames', label: 'Which ones? Include accounts, signing and marketing tools.' },
      {
        kind: 'one',
        key: 'integration',
        label: 'Do those systems talk to each other?',
        options: ['Mostly, yes', 'Some do, some do not', 'No — the same information gets typed in more than once'],
      },
    ],
  },
  {
    title: 'Where the time actually goes',
    blurb: 'The most useful section on the form.',
    fields: [
      {
        kind: 'many',
        key: 'timeSinks',
        label: 'Which of these eat the most time each week?',
        note: 'Tick everything that applies.',
        options: [
          'Answering the same questions repeatedly',
          'Chasing people for documents',
          'Arranging and rearranging viewings',
          'Matching applicants to properties',
          'Referencing and credit checks',
          'Tenancy renewals and notices',
          'Maintenance requests and contractors',
          'Compliance certificates and renewals',
          'Writing and publishing listings',
          'Chasing rent or payments',
          'Reporting to landlords or vendors',
          'Invoicing and bookkeeping',
        ],
      },
      { kind: 'text', key: 'worstOne', label: 'Of everything you ticked, which single one costs you the most?' },
      { kind: 'long', key: 'badWeek', label: 'Think of a recent week that went badly. What actually happened?', note: 'A real example tells us more than any tick box above.', rows: 4 },
      { kind: 'one', key: 'hours', label: 'Roughly how many hours a week does the team spend on all that?', options: ['Under 5', '5 – 15', '15 – 40', 'More than 40', 'No idea'] },
    ],
  },
  {
    title: 'What it is costing you',
    fields: [
      {
        kind: 'one',
        key: 'lostBusiness',
        label: 'Have you lost business because something was slow or fell through?',
        options: ['Yes, regularly', 'Yes, occasionally', 'Not that I am aware of', 'No'],
      },
      { kind: 'long', key: 'lostExample', label: 'If yes — what happened?', note: 'One example beats a general answer.' },
      { kind: 'long', key: 'puttingOff', label: 'What have you been putting off because there is never time?' },
      {
        kind: 'one',
        key: 'growthBlocker',
        label: 'What stops you taking on more properties or clients right now?',
        options: ['Not enough hours in the team', 'Cost of hiring', 'Admin would not keep up', 'Finding good staff', 'Nothing — growth is not the problem'],
      },
    ],
  },
  {
    title: 'What you have already tried',
    fields: [
      { kind: 'one', key: 'tried', label: 'Tried software, a virtual assistant or an agency for any of this?', options: ['Yes', 'No'] },
      { kind: 'long', key: 'triedWhat', label: 'If yes — what was it, and why did it not stick?' },
    ],
  },
  {
    title: 'What good would look like',
    fields: [
      { kind: 'long', key: 'takeAway', label: 'If one job could be taken off your plate tomorrow, what would it be?' },
      {
        kind: 'many',
        key: 'priorities',
        label: 'What matters most?',
        note: 'Pick your top three.',
        options: [
          'Replying to people faster',
          'Fewer manual steps',
          'Lower staffing cost',
          'Better visibility',
          'Handling more without hiring',
          'Fewer mistakes',
          'Being available out of hours',
          'Getting your evenings back',
        ],
      },
      { kind: 'long', key: 'ninetyDays', label: 'If this went well, what would be different in ninety days?' },
      { kind: 'long', key: 'goodWeek', label: 'How do you currently judge whether a week went well?', note: 'Whatever you actually look at — a number, a feeling, an empty inbox.' },
      { kind: 'long', key: 'notAutomate', label: 'Anything you would NOT want automated or handed to someone else?', note: 'Worth saying early. Some things should stay with a person.' },
    ],
  },
  {
    title: 'Practical things',
    fields: [
      { kind: 'one', key: 'timeline', label: 'When would you want something in place?', options: ['As soon as possible', 'Within 1 – 3 months', 'Within 3 – 6 months', 'Just exploring'] },
      {
        kind: 'one',
        key: 'budget',
        label: 'Is there a budget range in mind?',
        note: 'Entirely optional, and it will not change our advice.',
        options: ['Under £500 a month', '£500 – £1,500', '£1,500 – £3,000', 'More than £3,000', 'Would rather discuss it', 'No idea yet'],
      },
      { kind: 'text', key: 'decisionMakers', label: 'Who else would be involved in deciding?' },
      { kind: 'text', key: 'contact', label: 'Best way and time to reach you' },
    ],
  },
  {
    title: 'Anything else',
    fields: [{ kind: 'long', key: 'anythingElse', label: 'Anything we have not asked that we should know?', rows: 4 }],
  },
];

type Answers = Record<string, string | string[]>;

export default function Discovery() {
  const [answers, setAnswers] = useState<Answers>({});
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  const set = (key: string, value: string | string[]) =>
    setAnswers((a) => ({ ...a, [key]: value }));

  const toggle = (key: string, option: string) =>
    setAnswers((a) => {
      const current = Array.isArray(a[key]) ? (a[key] as string[]) : [];
      return {
        ...a,
        [key]: current.includes(option) ? current.filter((o) => o !== option) : [...current, option],
      };
    });

  const total = SECTIONS.flatMap((s) => s.fields).length;
  const done = SECTIONS.flatMap((s) => s.fields).filter((f) => {
    const v = answers[f.key];
    return Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== '';
  }).length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setState('sending');
    try {
      const res = await fetch('/api/discovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(answers),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? 'Something went wrong. Please try again.');
        setState('error');
        return;
      }
      setState('sent');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('We could not reach the server. Check your connection and try again.');
      setState('error');
    }
  }

  if (state === 'sent') {
    return (
      <div className="bg-dark-surface min-h-screen pt-28 pb-20 font-outfit">
        <div className="max-w-xl mx-auto px-4 text-center">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15">
            <Check className="h-7 w-7 text-emerald-400" />
          </div>
          <h1 className="text-3xl font-bold text-white mb-4">Thank you — that is with us.</h1>
          <p className="text-gray-400 leading-relaxed">
            We read these properly rather than skim them, so give us a day. When we come back it
            will be with something specific about your business, not a brochure.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-dark-surface min-h-screen pt-24 pb-20 font-outfit">
      <div className="max-w-3xl mx-auto px-4 sm:px-6">

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mb-10">
          <div className="text-xs font-bold uppercase tracking-widest text-primary-400 mb-3">
            Understanding your business
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white mb-4">
            A few questions before we speak
          </h1>
          <p className="text-gray-400 leading-relaxed">
            Mostly tick boxes, about ten minutes. Nothing is compulsory — skip anything that does
            not apply or that you would rather talk through. Rough numbers are fine; we are after
            the shape of the problem rather than precision.
          </p>
          <p className="text-gray-500 text-sm mt-4">
            Answering it beforehand means our first call is about what we would do, instead of us
            asking you to describe your own business.
          </p>
        </motion.div>

        {/* Progress, so a long form does not feel bottomless */}
        <div className="sticky top-16 z-20 -mx-4 mb-8 bg-dark-surface/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="flex items-center justify-between text-xs text-gray-500 mb-2">
            <span>{done} of {total} answered</span>
            <span>{Math.round((done / total) * 100)}%</span>
          </div>
          <div className="h-1 rounded-full bg-dark-panel overflow-hidden">
            <div
              className="h-full rounded-full bg-primary-500 transition-all duration-300"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </div>
        </div>

        <form onSubmit={submit} className="space-y-12">
          {/* Honeypot: hidden from people, irresistible to bots. */}
          <input
            type="text" name="website2" tabIndex={-1} autoComplete="off" aria-hidden="true"
            className="absolute left-[-9999px] h-0 w-0 opacity-0"
            onChange={(e) => set('website2', e.target.value)}
          />

          {SECTIONS.map((section, si) => (
            <section key={section.title}>
              <div className="mb-6 border-b border-white/10 pb-3">
                <h2 className="text-xl font-bold text-white">
                  <span className="text-primary-500 mr-2">{String(si + 1).padStart(2, '0')}</span>
                  {section.title}
                </h2>
                {section.blurb && <p className="mt-1 text-sm text-gray-500">{section.blurb}</p>}
              </div>

              <div className="space-y-7">
                {section.fields.map((field) => (
                  <div key={field.key}>
                    <label htmlFor={field.key} className="block text-sm font-semibold text-gray-200">
                      {field.label}
                      {'required' in field && field.required && (
                        <span className="text-primary-400"> *</span>
                      )}
                    </label>
                    {field.note && <p className="mt-1 text-xs text-gray-500">{field.note}</p>}

                    {field.kind === 'text' && (
                      <input
                        id={field.key}
                        type={field.type ?? 'text'}
                        required={field.required}
                        value={(answers[field.key] as string) ?? ''}
                        onChange={(e) => set(field.key, e.target.value)}
                        className="mt-2 w-full rounded-xl border border-dark-border bg-dark-panel px-4 py-3 text-white placeholder-gray-600 outline-none transition focus:border-primary-500"
                      />
                    )}

                    {field.kind === 'long' && (
                      <textarea
                        id={field.key}
                        rows={field.rows ?? 3}
                        value={(answers[field.key] as string) ?? ''}
                        onChange={(e) => set(field.key, e.target.value)}
                        className="mt-2 w-full resize-y rounded-xl border border-dark-border bg-dark-panel px-4 py-3 text-white placeholder-gray-600 outline-none transition focus:border-primary-500"
                      />
                    )}

                    {(field.kind === 'one' || field.kind === 'many') && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {field.options.map((option) => {
                          const selected =
                            field.kind === 'one'
                              ? answers[field.key] === option
                              : Array.isArray(answers[field.key]) &&
                                (answers[field.key] as string[]).includes(option);
                          return (
                            <button
                              key={option}
                              type="button"
                              onClick={() =>
                                field.kind === 'one' ? set(field.key, option) : toggle(field.key, option)
                              }
                              aria-pressed={selected}
                              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                                selected
                                  ? 'border-primary-500 bg-primary-500/10 text-white'
                                  : 'border-dark-border bg-dark-panel text-gray-400 hover:border-white/20 hover:text-gray-200'
                              }`}
                            >
                              <span
                                className={`flex h-4 w-4 flex-none items-center justify-center border ${
                                  field.kind === 'one' ? 'rounded-full' : 'rounded'
                                } ${selected ? 'border-primary-500 bg-primary-500' : 'border-gray-600'}`}
                              >
                                {selected && <Check className="h-3 w-3 text-dark-surface" />}
                              </span>
                              {option}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}

          {state === 'error' && (
            <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
              <span>{error}</span>
            </div>
          )}

          <div className="border-t border-white/10 pt-8">
            <button
              type="submit"
              disabled={state === 'sending'}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-8 py-4 text-lg font-bold text-dark-surface shadow-xl transition hover:bg-gray-100 disabled:opacity-60"
            >
              {state === 'sending' ? 'Sending…' : 'Send it over'}
              {state !== 'sending' && <Send className="h-5 w-5" />}
            </button>
            <p className="mt-4 text-xs text-gray-500">
              Your answers are emailed straight to us and are not stored on this website. We use
              them to prepare for our call and for nothing else.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
