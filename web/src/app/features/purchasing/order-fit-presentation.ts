import { formatMoney, formatMoneyShort } from '../../shared/presentation/money';
import { formatBps } from '../../shared/presentation/percent';
import { formatQuantity } from '../../shared/presentation/quantity';
import type { RulerMark, RulerPart } from '../../shared/ui/ruler/ruler';
import { OrderBudgetFit, OrderFit, OrderItemFit } from './purchasing.models';

/** One fact a decision rests on: the point first, then the figures behind it. */
export interface FitFact {
  readonly tone: 'success' | 'warning' | 'danger' | 'plain';
  readonly title: string;
  readonly text: string;
  readonly list: readonly string[];
  readonly bar: {
    readonly label: string;
    readonly parts: readonly RulerPart[];
    readonly marks: readonly RulerMark[];
    readonly max: number;
  } | null;
}

/**
 * What a person needs to know before approving an order, from the server's figures: does it fit each budget it is spent from, does it cost
 * what was planned, and does it buy more than was planned. An order for one planned item says all of it; an order for many names only the
 * lines that differ. The project as a whole is named only when it would go over while every part this order touches still fits.
 */
export function presentFit(fit: OrderFit, currency: string): readonly FitFact[] {
  const wholeIsOver =
    fit.project.leftMinor < 0 && fit.divisions.every((division) => division.leftMinor >= 0);
  return [
    ...(wholeIsOver ? [budgetFact(fit.project, 'the whole project', currency)] : []),
    ...fit.divisions.map((division) =>
      budgetFact(
        division,
        division.division === null ? 'work with no division' : division.name,
        currency,
      ),
    ),
    ...priceFacts(fit.items, currency),
    ...quantityFacts(onePerPlannedItem(fit.items)),
  ];
}

/** Two lines for the same planned item share one quantity: the server counts them together, so they are one thing to say. */
function onePerPlannedItem(items: readonly OrderItemFit[]): readonly OrderItemFit[] {
  const seen = new Map<string, OrderItemFit>();
  for (const item of items) {
    const key = [
      item.description.toLowerCase(),
      item.unit.toLowerCase(),
      item.plannedQuantity,
      item.boughtQuantity,
      item.quantityAfterOrder,
    ].join('|');
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()];
}

function budgetFact(fit: OrderBudgetFit, name: string, currency: string): FitFact {
  const short = (minor: number) => formatMoneyShort(minor, currency);
  const over = fit.leftMinor < 0;
  if (fit.budgetMinor <= 0)
    return {
      tone: 'danger',
      title: `There is no budget for ${name}`,
      text: `All ${formatMoney(fit.orderMinor, currency)} of it would be outside the budget.`,
      list: [],
      bar: null,
    };
  const used = fit.actualMinor + fit.committedMinor;
  const parts: RulerPart[] = [
    { fill: 'solid', length: fit.actualMinor, name: 'Spent', text: short(fit.actualMinor) },
    { fill: 'soft', length: fit.committedMinor, name: 'On order', text: short(fit.committedMinor) },
    { fill: 'asked', length: fit.orderMinor, name: 'This order', text: short(fit.orderMinor) },
    { fill: 'faint', length: Math.max(0, fit.leftMinor), name: 'Left', text: short(fit.leftMinor) },
  ];
  return {
    tone: over ? 'danger' : fit.health === 'NearLimit' ? 'warning' : 'success',
    title: over
      ? `${sentence(name)} would go over its ${short(fit.budgetMinor)} by ${short(-fit.leftMinor)}`
      : fit.health === 'NearLimit'
        ? `It fits, but leaves only ${short(fit.leftMinor)} for ${lower(name)}`
        : `It fits. ${sentence(name)} keeps ${short(fit.leftMinor)} of its ${short(fit.budgetMinor)}`,
    text: '',
    list: [],
    bar: {
      label: `${sentence(name)}: budget ${formatMoney(fit.budgetMinor, currency)}, spent ${formatMoney(fit.actualMinor, currency)}, on order ${formatMoney(fit.committedMinor, currency)}, this order ${formatMoney(fit.orderMinor, currency)}.`,
      parts: parts.filter((part) => part.length > 0),
      marks: over ? [{ at: fit.budgetMinor, name: 'Budget', text: short(fit.budgetMinor) }] : [],
      max: Math.max(fit.budgetMinor, used + fit.orderMinor),
    },
  };
}

function priceFacts(items: readonly OrderItemFit[], currency: string): readonly FitFact[] {
  const money = (minor: number) => formatMoney(Math.abs(minor), currency);
  const compared = items.filter((item) => item.unitDifferenceMinor !== null);
  const differ = compared.filter((item) => item.unitDifferenceMinor !== 0);
  if (differ.length === 0) return [];
  const words = (item: OrderItemFit) => {
    const dearer = item.unitDifferenceMinor! > 0;
    return {
      dearer,
      point: `${money(item.unitDifferenceMinor!)} ${dearer ? 'more' : 'less'} per ${item.unit} than the budget`,
      whole: money(item.lineDifferenceMinor ?? 0),
    };
  };
  if (compared.length === 1) {
    const item = differ[0]!;
    const { dearer, point, whole } = words(item);
    const share =
      item.differenceBps === null
        ? ''
        : `, ${formatBps(Math.abs(item.differenceBps))} ${dearer ? 'higher' : 'lower'}`;
    return [
      {
        tone: dearer ? 'warning' : 'success',
        title: point,
        text: `${money(item.unitCostMinor)} against ${money(item.plannedUnitCostMinor!)}${share}. On this order that is ${whole}.`,
        list: [],
        bar: null,
      },
    ];
  }
  const dearer = differ.filter((item) => item.unitDifferenceMinor! > 0).length;
  return [
    {
      tone: dearer > 0 ? 'warning' : 'success',
      title:
        dearer > 0
          ? `${dearer} of ${compared.length} prices ${dearer === 1 ? 'is' : 'are'} higher than the budget`
          : `${differ.length} of ${compared.length} prices ${differ.length === 1 ? 'is' : 'are'} lower than the budget`,
      text: '',
      list: differ.map((item) => {
        const { point, whole } = words(item);
        return `${item.description}: ${point}, ${whole} on this order`;
      }),
      bar: null,
    },
  ];
}

function quantityFacts(items: readonly OrderItemFit[]): readonly FitFact[] {
  const amount = (item: OrderItemFit, quantity: number) =>
    `${formatQuantity(quantity)} ${item.unit}`;
  const beyond = items.filter((item) => item.quantityAfterOrder > item.plannedQuantity);
  const past = (item: OrderItemFit) =>
    `${amount(item, item.quantityAfterOrder)} would be bought, ${amount(item, item.quantityAfterOrder - item.plannedQuantity)} more than planned`;
  if (items.length === 1) {
    const item = items[0]!;
    if (beyond.length > 0)
      return [
        {
          tone: 'warning',
          title: past(item),
          text: `The budget planned ${amount(item, item.plannedQuantity)}. Already bought or on order: ${amount(item, item.boughtQuantity)}.`,
          list: [],
          bar: null,
        },
      ];
    // "1 of the 1 lot" says nothing.
    if (item.plannedQuantity <= 1) return [];
    return [
      {
        tone: 'plain',
        title: `${formatQuantity(item.quantityAfterOrder)} of the ${amount(item, item.plannedQuantity)} planned would be bought`,
        text:
          item.boughtQuantity > 0
            ? `${amount(item, item.boughtQuantity)} already bought or on order.`
            : 'None of it is bought yet.',
        list: [],
        bar: null,
      },
    ];
  }
  return beyond.length === 0
    ? []
    : [
        {
          tone: 'warning',
          title: `${beyond.length} of ${items.length} items would pass the quantity planned`,
          text: '',
          list: beyond.map((item) => `${item.description}: ${past(item)}`),
          bar: null,
        },
      ];
}

const sentence = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
const lower = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);
