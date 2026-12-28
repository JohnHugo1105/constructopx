import { formatDate } from '../../shared/presentation/business-time';
import { formatMoney, formatMoneyShort } from '../../shared/presentation/money';
import { formatBpsWhole } from '../../shared/presentation/percent';
import type { RulerGap, RulerMark, RulerPart } from '../../shared/ui/ruler/ruler';
import {
  CommitmentPosition,
  HealthSignal,
  ProgressForecast,
  VarianceBasis,
} from '../costing/costing.models';
import { contractPriceOf } from '../projects/contract-price';
import { isFinished } from '../projects/project-status';
import { ProjectStatus } from '../projects/projects.models';
import { ProjectOutlook, ProjectStanding } from './outlook.models';

/** Where the cost ends up, named for what says so: the pace of the work, what is already promised, or the finished project itself. */
export interface Finish {
  readonly name: 'Likely finish' | 'With orders' | 'Final cost';
  readonly atMinor: number;
  /** Over the budget when positive, under it when negative. */
  readonly overMinor: number;
}

/** What the company keeps of the contract price, and what the price was lessened by. */
export interface Margin {
  readonly name: string;
  readonly amountMinor: number;
  readonly less: string;
}

/** The amounts a cost ruler is drawn from, all on the same basis. */
export interface RulerFigures {
  readonly basis: VarianceBasis;
  readonly budgetMinor: number;
  readonly spentMinor: number;
  readonly orderedMinor: number;
  /** Null while nobody can say where the project will finish. */
  readonly finish: Finish | null;
  readonly contractPriceMinor: number | null;
  readonly margin: Margin | null;
}

export interface CostRuler {
  readonly label: string;
  readonly parts: readonly RulerPart[];
  readonly marks: readonly RulerMark[];
  readonly distance: RulerGap | null;
  readonly max: number;
}

export interface NextStep {
  readonly label: string;
  /** The project's page it leads to. */
  readonly page: 'budget' | 'costs' | 'progress';
}

export interface OutlookView {
  readonly strip: readonly string[];
  readonly title: string;
  /** The two amounts behind the title; a phone leaves them to the ruler. */
  readonly detail: string;
  readonly margin: string;
  readonly ruler: CostRuler | null;
  readonly why: { readonly point: string; readonly rest: string } | null;
  readonly step: NextStep;
}

/** What the person can do about it, which decides the words of the next step. */
export interface OutlookContext {
  readonly currency: string;
  /** Name the project: the page is not the project's own. */
  readonly named: boolean;
  readonly canWriteBudget: boolean;
  readonly canReadProgress: boolean;
  readonly canWriteProgress: boolean;
}

/**
 * On budget: exactly on it, or under it by less than half a percent, because a forecast is not more exact than that. Over is over from the
 * first centavo, as the server counts it, so a headline never says "on budget" beside a chip that says over.
 */
export function isOnBudget(overMinor: number, budgetMinor: number): boolean {
  return overMinor <= 0 && -overMinor < budgetMinor * 0.005;
}

/** The figures a project's own page and its row in the list share, so both are told by the same rules. */
interface Measures {
  readonly status: ProjectStatus;
  readonly basis: VarianceBasis;
  readonly budgetMinor: number;
  readonly spentMinor: number;
  readonly remainingMinor: number;
  readonly commitments: CommitmentPosition | null;
  readonly forecast: ProgressForecast | null;
  readonly signal: HealthSignal | null;
  readonly contractPriceMinor: number | null;
  /** The contract price less what is spent, less the budget and less the likely finish. */
  readonly margins: {
    readonly now: number | null;
    readonly onBudget: number | null;
    readonly atFinish: number | null;
  };
}

function measuresOf(outlook: ProjectOutlook): Measures {
  return {
    status: outlook.projectStatus,
    basis: outlook.basis,
    budgetMinor: outlook.position.budgetMinor,
    spentMinor: outlook.position.actualMinor,
    remainingMinor: outlook.position.remainingMinor,
    commitments: outlook.commitments,
    forecast: outlook.forecast,
    signal: outlook.healthSignal,
    contractPriceMinor: contractPriceOf(outlook.contractPriceMinor),
    margins: {
      now: outlook.marginAfterActualMinor,
      onBudget: outlook.budgetMarginMinor,
      atFinish: outlook.forecastMarginMinor,
    },
  };
}

function measuresOfStanding(project: ProjectStanding, basis: VarianceBasis): Measures {
  return {
    status: project.status,
    basis,
    budgetMinor: project.budgetMinor,
    spentMinor: project.actualMinor,
    remainingMinor: project.remainingMinor,
    commitments: project.commitments,
    forecast: project.progressForecast,
    signal: project.healthSignal,
    contractPriceMinor: contractPriceOf(project.contractPriceMinor),
    margins: {
      now: project.marginAfterActualMinor,
      onBudget: project.budgetMarginMinor,
      atFinish: project.forecastMarginMinor,
    },
  };
}

/**
 * Where the cost ends up. The orders say it when the server's verdict rests on them: what is promised already breaks the budget by more than
 * the pace of the work does. A finished project cost what it cost. Otherwise the work recorded as done says it, once there is any.
 */
function finishOf(of: Measures): Finish | null {
  if (of.commitments && of.signal?.health === 'OverBudget' && of.signal.source === 'Committed')
    return {
      name: 'With orders',
      atMinor: of.commitments.forecastMinor,
      overMinor: of.signal.overBudgetMinor,
    };
  if (isFinished(of.status))
    return of.budgetMinor > 0
      ? { name: 'Final cost', atMinor: of.spentMinor, overMinor: -of.remainingMinor }
      : null;
  return of.forecast ? likelyFinish(of.forecast) : null;
}

export function likelyFinish(
  forecast: Pick<ProgressForecast, 'estimateAtCompletionMinor' | 'overBudgetMinor'>,
): Finish {
  return {
    name: 'Likely finish',
    atMinor: forecast.estimateAtCompletionMinor,
    overMinor: forecast.overBudgetMinor,
  };
}

/** Null without a contract price, and while the orders already break the budget: what is left then is not known. */
function marginOf(of: Measures): Margin | null {
  if (of.contractPriceMinor === null) return null;
  const margin = (name: string, amountMinor: number | null, less: string): Margin | null =>
    amountMinor === null ? null : { name, amountMinor, less };
  switch (finishOf(of)?.name) {
    case 'With orders':
      return null;
    case 'Final cost':
      return margin('Margin kept', of.margins.now, 'what was spent');
    case 'Likely finish':
      return likelyMargin(of.margins.atFinish);
    default:
      return of.budgetMinor > 0
        ? margin('Margin on budget', of.margins.onBudget, 'the budget')
        : null;
  }
}

export function likelyMargin(amountMinor: number | null): Margin | null {
  return amountMinor === null
    ? null
    : { name: 'Margin you would keep', amountMinor, less: 'the likely final cost' };
}

function figuresOf(of: Measures): RulerFigures {
  return {
    basis: of.basis,
    budgetMinor: of.budgetMinor,
    spentMinor: of.spentMinor,
    orderedMinor: of.commitments?.committedMinor ?? 0,
    finish: finishOf(of),
    contractPriceMinor: of.contractPriceMinor,
    margin: marginOf(of),
  };
}

/** A project of the list as a small ruler and the five figures people compare projects by. */
export interface StandingView {
  readonly ruler: CostRuler | null;
  readonly facts: readonly { readonly name: string; readonly text: string }[];
  /** Said instead of figures while there is nothing to measure. */
  readonly words: string;
}

/** @param recordsWork Whether the company records progress at all: one that does not is never told that its work is "not recorded". */
export function presentStanding(
  project: ProjectStanding,
  basis: VarianceBasis,
  currency: string,
  recordsWork = true,
): StandingView {
  const of = measuresOfStanding(project, basis);
  const price = of.contractPriceMinor;
  const short = (minor: number) => formatMoneyShort(minor, currency);
  const ruler = costRuler(figuresOf(of), currency);
  if (ruler === null) {
    const none = isFinished(project.status)
      ? 'It had no budget, so there is nothing to compare.'
      : 'No budget yet, so there is nothing to compare.';
    return {
      ruler,
      facts: [],
      words: price === null ? none : `The contract is ${short(price)}. ${none}`,
    };
  }
  const finish = finishOf(of);
  return {
    ruler,
    words: '',
    facts: [
      { name: 'Budget', text: of.budgetMinor > 0 ? short(of.budgetMinor) : 'Not set' },
      { name: 'Spent', text: short(of.spentMinor) },
      // What a finished project cost is what is spent, so its row says how it ended instead of the same amount twice.
      ...(finish?.name === 'Final cost'
        ? [{ name: 'Finished', text: againstBudget(finish, of.budgetMinor, currency) }]
        : finish
          ? [{ name: finish.name, text: short(finish.atMinor) }]
          : recordsWork
            ? [{ name: 'Likely finish', text: 'Not known yet' }]
            : []),
      { name: 'Contract price', text: price === null ? 'Not set' : short(price) },
      ...(of.forecast
        ? [{ name: 'Work done', text: formatBpsWhole(of.forecast.percentCompleteBps) }]
        : recordsWork
          ? [{ name: 'Work done', text: 'Not recorded' }]
          : []),
    ],
  };
}

/** "₱10.84M over", "₱2.44M under" or "On budget". */
function againstBudget(finish: Finish, budgetMinor: number, currency: string): string {
  if (isOnBudget(finish.overMinor, budgetMinor)) return 'On budget';
  const amount = formatMoneyShort(Math.abs(finish.overMinor), currency);
  return `${amount} ${finish.overMinor > 0 ? 'over' : 'under'}`;
}

/**
 * The cost ruler: zero on the left, the contract price on the right, with what is spent, ordered and free laid along it and the budget and
 * the finish marked. Null when there is nothing to measure. The contract price includes VAT, so it is left off a ruler whose other amounts
 * do not.
 */
export function costRuler(figures: RulerFigures, currency: string): CostRuler | null {
  const { budgetMinor: budget, spentMinor: spent, orderedMinor: ordered, finish, margin } = figures;
  if (budget <= 0 && spent <= 0 && ordered <= 0) return null;

  const price = figures.basis === 'IncludingVat' ? figures.contractPriceMinor : null;
  const booked = spent + ordered;
  const top = Math.max(budget, booked);
  const end = Math.max(top, finish?.atMinor ?? 0);
  const max = Math.max(end, price ?? 0);
  const short = (minor: number) => formatMoneyShort(minor, currency);
  const exact = (minor: number) => formatMoney(minor, currency);
  const apart = finish !== null && !isOnBudget(finish.overMinor, budget) && budget > 0;
  const over = apart && finish.overMinor > 0;

  const parts: RulerPart[] = [
    {
      fill: 'solid',
      length: spent,
      name: 'Spent',
      text: short(spent),
      note: `${exact(spent)}: supplier bills, subcontractor claims and approved payroll recorded so far.`,
    },
  ];
  if (ordered > 0)
    parts.push({
      fill: 'soft',
      length: ordered,
      name: 'Ordered, not billed',
      short: 'Ordered',
      text: short(ordered),
      note: `${exact(ordered)} promised in approved orders and subcontracts. It becomes spent when the bill arrives.`,
    });
  if (top > booked)
    parts.push(
      finish?.name === 'Final cost'
        ? {
            fill: 'faint',
            length: top - booked,
            name: 'Budget not used',
            short: 'Not used',
            text: short(top - booked),
            note: `The project finished with ${exact(top - booked)} of its budget not needed.`,
          }
        : {
            fill: 'faint',
            length: top - booked,
            name: 'Budget still free',
            short: 'Still free',
            text: short(top - booked),
            note: `${exact(top - booked)} of the budget is neither spent nor promised to anyone yet.`,
          },
    );
  if (over && finish.name === 'Likely finish')
    parts.push({
      fill: 'hatched',
      length: Math.max(0, finish.atMinor - top),
      name: 'Likely over budget',
      short: 'Over',
      text: short(finish.overMinor),
      note: `At the pace so far the project costs ${exact(finish.atMinor)}: the budget, times what is spent, divided by what the work done is worth.`,
    });
  if (price !== null && margin !== null)
    parts.push({
      fill: 'open',
      length: max - end,
      name: margin.name,
      short: 'Margin',
      text: short(margin.amountMinor),
      note: `The contract price of ${exact(price)} less ${margin.less}.`,
    });
  // No margin can be told yet, so the rest of the price is named for what it is.
  else if (price !== null && price > end && finish?.name !== 'Likely finish')
    parts.push({
      fill: 'open',
      length: price - end,
      name: 'Left of the contract price',
      short: 'Left',
      text: short(price - end),
      note: `The contract price of ${exact(price)} less what is spent${ordered > 0 ? ' and ordered' : ''} so far. The work that is left is still to be paid from it.`,
    });

  const marks: RulerMark[] = [];
  if (budget > 0) marks.push({ at: budget, name: 'Budget', text: short(budget) });
  if (apart)
    marks.push({ at: finish.atMinor, name: finish.name, text: short(finish.atMinor), over });
  if (price !== null) marks.push({ at: price, name: 'Contract price', text: short(price) });

  return {
    label: rulerSentence(figures, currency),
    parts,
    marks,
    max,
    distance: apart
      ? {
          from: Math.min(budget, finish.atMinor),
          to: Math.max(budget, finish.atMinor),
          text: againstBudget(finish, budget, currency),
        }
      : null,
  };
}

function rulerSentence(figures: RulerFigures, currency: string): string {
  const said = (minor: number) => formatMoney(minor, currency, { fraction: 'auto' });
  const { finish } = figures;
  const facts = [`Spent ${said(figures.spentMinor)}`];
  if (figures.orderedMinor > 0) facts.push(`ordered but not billed ${said(figures.orderedMinor)}`);
  facts.push(figures.budgetMinor > 0 ? `budget ${said(figures.budgetMinor)}` : 'no budget set');
  if (finish?.name === 'Likely finish') facts.push(`likely finish ${said(finish.atMinor)}`);
  if (finish?.name === 'With orders') facts.push(`spent and ordered ${said(finish.atMinor)}`);
  if (figures.contractPriceMinor !== null)
    facts.push(`contract price ${said(figures.contractPriceMinor)}`);
  return `${facts.join(', ')}.`;
}

/** Where the project will finish in one line: the answer the page leads with. */
function titleOf(of: Measures, currency: string): string {
  const short = (minor: number) => formatMoneyShort(minor, currency);
  const { budgetMinor, spentMinor, remainingMinor } = of;
  if (budgetMinor <= 0) {
    if (spentMinor > 0) return `${short(spentMinor)} spent with no budget set`;
    return of.commitments
      ? `${short(of.commitments.committedMinor)} ordered with no budget set`
      : 'No budget yet';
  }

  const finish = finishOf(of);
  if (finish?.name === 'With orders')
    return `What is spent and ordered is ${short(finish.overMinor)} over budget`;
  if (finish) {
    const start = finish.name === 'Final cost' ? 'Finished' : 'On course to finish';
    return isOnBudget(finish.overMinor, budgetMinor)
      ? `${start} on budget`
      : `${start} ${againstBudget(finish, budgetMinor, currency)} budget`;
  }
  if (remainingMinor < 0) return `${short(-remainingMinor)} over budget already`;
  return spentMinor > 0
    ? `${short(spentMinor)} spent of a ${short(budgetMinor)} budget`
    : `${short(budgetMinor)} budgeted, nothing spent yet`;
}

function detailOf(of: Measures, currency: string): string {
  const short = (minor: number) => formatMoneyShort(minor, currency);
  const against = `against a budget of ${short(of.budgetMinor)}.`;
  const finish = finishOf(of);
  switch (finish?.name) {
    case 'With orders':
      return `${short(of.spentMinor)} is spent and ${short(of.commitments?.committedMinor ?? 0)} ordered ${against}`;
    case 'Final cost':
      return `It cost ${short(finish.atMinor)} ${against}`;
    case 'Likely finish':
      return `It would cost ${short(finish.atMinor)} ${against}`;
    default:
      return '';
  }
}

function marginSentence(of: Measures, currency: string): string {
  const margin = marginOf(of);
  if (!margin) return '';
  const amount = formatMoneyShort(Math.abs(margin.amountMinor), currency);
  if (margin.amountMinor < 0) return `That is ${amount} more than the contract price.`;
  switch (finishOf(of)?.name) {
    case 'Final cost':
      return `You keep ${amount} of the contract price.`;
    case 'Likely finish':
      return `You would still keep ${amount} of the contract price.`;
    default:
      return `If it stays on budget you keep ${amount} of the contract price.`;
  }
}

/** Why the project is heading there, and the one thing to do about it. */
function reasonOf(
  outlook: ProjectOutlook,
  of: Measures,
  context: OutlookContext,
): { readonly why: OutlookView['why']; readonly step: NextStep } {
  const short = (minor: number) => formatMoneyShort(minor, context.currency);
  const budget: NextStep = { label: 'See the budget', page: 'budget' };
  const progress: NextStep = context.canWriteProgress
    ? { label: 'Update progress', page: 'progress' }
    : context.canReadProgress
      ? { label: 'See the progress', page: 'progress' }
      : budget;
  const finish = finishOf(of);

  if (of.budgetMinor <= 0)
    return {
      why: {
        point: 'There is nothing to compare the costs with.',
        rest: 'With a budget you see what is left and where the project will finish.',
      },
      step: context.canWriteBudget ? { label: 'Set the budget', page: 'budget' } : budget,
    };
  if (finish?.name === 'With orders')
    return {
      why: {
        point: 'More is ordered than the budget has left.',
        rest: `${short(of.commitments?.committedMinor ?? 0)} is ordered and not billed yet, with ${short(of.remainingMinor)} of the budget unspent.`,
      },
      step: budget,
    };
  if (finish?.name === 'Final cost') return { why: null, step: budget };
  if (!finish)
    return context.canReadProgress
      ? {
          why: {
            point: 'No progress is recorded yet.',
            rest: 'Record how much of the work is done to see where the project will finish.',
          },
          step: progress,
        }
      : { why: null, step: budget };

  const first = outlook.divisions[0];
  if (finish.overMinor > 0 && first && (first.aheadMinor ?? 0) > 0) {
    if (!first.earnedMinor)
      return {
        why: {
          point: `${short(first.actualMinor)} is spent on ${first.division === null ? 'work with no division' : first.name}, and no progress is recorded for it.`,
          rest: 'Until it is, this figure may read too high.',
        },
        step: progress,
      };
    return {
      why: {
        point: `${first.name} costs are ahead of the work.`,
        rest: `${short(first.actualMinor)} spent for ${short(first.earnedMinor)} of recorded work.`,
      },
      step: { label: 'See the costs', page: 'costs' },
    };
  }
  return {
    why: {
      point: 'Costs are in step with the work recorded.',
      rest: 'Keep progress up to date each week so this stays true.',
    },
    step: budget,
  };
}

/** The outlook as the lead panel shows it. */
export function presentOutlook(outlook: ProjectOutlook, context: OutlookContext): OutlookView {
  const of = measuresOf(outlook);
  const strip = context.named ? [outlook.projectName] : [];
  // How far the work should be is asked while there is work left.
  if (outlook.forecast && !isFinished(of.status)) {
    const built = `${formatBpsWhole(outlook.forecast.percentCompleteBps)} built`;
    strip.push(
      outlook.plannedPercentBps === null
        ? built
        : `${built}, ${formatBpsWhole(outlook.plannedPercentBps)} planned`,
    );
  }
  if (!context.named && outlook.progressUpdatedOn && !isFinished(of.status))
    strip.push(`Progress from ${formatDate(outlook.progressUpdatedOn)}`);
  if (of.budgetMinor > 0 || of.spentMinor > 0)
    strip.push(of.basis === 'ExcludingVat' ? 'Before VAT' : 'With VAT');

  return {
    strip,
    title: titleOf(of, context.currency),
    detail: detailOf(of, context.currency),
    margin: marginSentence(of, context.currency),
    ruler: costRuler(figuresOf(of), context.currency),
    ...reasonOf(outlook, of, context),
  };
}
