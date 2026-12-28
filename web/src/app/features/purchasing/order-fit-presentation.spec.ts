import { FitFact, presentFit } from './order-fit-presentation';
import { budgetFit, itemFit, orderFit } from './purchasing.fixtures';
import { OrderFit } from './purchasing.models';

const facts = (overrides: Partial<OrderFit>) => presentFit(orderFit(overrides), 'PHP');
const only = (overrides: Partial<OrderFit>): FitFact => {
  const list = facts({ divisions: [], ...overrides });
  expect(list).toHaveLength(1);
  return list[0]!;
};

describe('the budget check on a draft order', () => {
  describe('the budget', () => {
    it('says that it fits and what the budget keeps, with every part on one ruler', () => {
      const fact = facts({})[0]!;

      expect(fact.tone).toBe('success');
      expect(fact.title).toBe('It fits. Finishes keeps ₱165K of its ₱900K');
      expect(fact.bar!.parts.map((part) => [part.name, part.text])).toEqual([
        ['Spent', '₱200K'],
        ['On order', '₱100K'],
        ['This order', '₱435K'],
        ['Left', '₱165K'],
      ]);
      expect(fact.bar!.max).toBe(90_000_000);
      expect(fact.bar!.marks).toEqual([]);
      // The exact amounts are in the ruler's words, for somebody who cannot see it.
      expect(fact.bar!.label).toContain('budget ₱900,000.00');
      expect(fact.bar!.label).toContain('this order ₱435,000.00');
    });

    it('warns when the order would leave little, by the health the server gives', () => {
      const fact = facts({
        divisions: [
          budgetFit({
            actualMinor: 40_000_000,
            leftMinor: -3_500_000 + 5_500_000,
            health: 'NearLimit',
          }),
        ],
      })[0]!;

      expect(fact.tone).toBe('warning');
      expect(fact.title).toBe('It fits, but leaves only ₱20K for finishes');
    });

    it('says by how much an order would go over, and marks where the budget ends', () => {
      const fact = facts({
        divisions: [
          budgetFit({ actualMinor: 45_000_000, leftMinor: -8_500_000, health: 'OverBudget' }),
        ],
      })[0]!;

      expect(fact.tone).toBe('danger');
      expect(fact.title).toBe('Finishes would go over its ₱900K by ₱85K');
      expect(fact.bar!.parts.map((part) => part.name)).toEqual(['Spent', 'On order', 'This order']);
      expect(fact.bar!.marks).toEqual([{ at: 90_000_000, name: 'Budget', text: '₱900K' }]);
      expect(fact.bar!.max).toBe(98_500_000);
    });

    it('says there is no budget at all, instead of drawing an empty ruler', () => {
      const fact = facts({
        divisions: [budgetFit({ budgetMinor: 0, leftMinor: -73_500_000, health: 'Unbudgeted' })],
      })[0]!;

      expect(fact.title).toBe('There is no budget for Finishes');
      expect(fact.text).toBe('All ₱435,000.00 of it would be outside the budget.');
      expect(fact.bar).toBeNull();
    });

    it('says first that the whole project would go over, when every part of the order still fits', () => {
      const project = budgetFit({ division: null, name: 'Whole project', leftMinor: -8_500_000 });

      expect(facts({ project }).map((fact) => [fact.tone, fact.title])).toEqual([
        ['danger', 'The whole project would go over its ₱900K by ₱85K'],
        ['success', 'It fits. Finishes keeps ₱165K of its ₱900K'],
      ]);
      // A division that goes over already says so: the project is not named on top of it.
      const divisions = [budgetFit({ leftMinor: -100, health: 'OverBudget' })];
      expect(facts({ project, divisions })).toHaveLength(1);
    });

    it('names work that is in no division in words, and gives each division its own answer', () => {
      const list = facts({
        divisions: [
          budgetFit({ division: null, name: 'Not yet assigned to a division', budgetMinor: 0 }),
          budgetFit(),
        ],
      });

      expect(list.map((fact) => fact.title)).toEqual([
        'There is no budget for work with no division',
        'It fits. Finishes keeps ₱165K of its ₱900K',
      ]);
    });
  });

  describe('the price', () => {
    const price = (overrides: Parameters<typeof itemFit>[0]) =>
      only({ items: [itemFit({ plannedQuantity: 1, quantityAfterOrder: 1, ...overrides })] });

    it('says a dearer price per unit, against what, by how much and what it comes to', () => {
      const fact = price({});

      expect(fact.tone).toBe('warning');
      expect(fact.title).toBe('₱50.00 more per m² than the budget');
      expect(fact.text).toBe(
        '₱1,450.00 against ₱1,400.00, 3.57% higher. On this order that is ₱15,000.00.',
      );
    });

    it('says a cheaper one as good news', () => {
      const fact = price({
        unitCostMinor: 130_000,
        unitDifferenceMinor: -10_000,
        differenceBps: -714,
        lineDifferenceMinor: -3_000_000,
      });

      expect(fact.tone).toBe('success');
      expect(fact.title).toBe('₱100.00 less per m² than the budget');
      expect(fact.text).toContain('7.14% lower. On this order that is ₱30,000.00.');
    });

    it('says nothing about a price that is the same, or that cannot be compared', () => {
      const same = itemFit({ unitDifferenceMinor: 0, plannedQuantity: 1, quantityAfterOrder: 1 });
      const unlike = itemFit({
        plannedUnitCostMinor: null,
        unitDifferenceMinor: null,
        differenceBps: null,
        lineDifferenceMinor: null,
        plannedQuantity: 1,
        quantityAfterOrder: 1,
      });

      expect(facts({ divisions: [], items: [same] })).toEqual([]);
      expect(facts({ divisions: [], items: [unlike] })).toEqual([]);
    });

    it('counts the dearer ones of several items and names only those that differ', () => {
      const fact = only({
        items: [
          itemFit(),
          itemFit({ lineNumber: 2, description: 'Grout', unitDifferenceMinor: 0 }),
          itemFit({
            lineNumber: 3,
            description: 'Tile adhesive',
            unit: 'bag',
            unitDifferenceMinor: -2_000,
            lineDifferenceMinor: -40_000,
          }),
        ],
      });

      expect(fact.tone).toBe('warning');
      expect(fact.title).toBe('1 of 3 prices is higher than the budget');
      expect(fact.list).toEqual([
        'Floor tiles 60x60: ₱50.00 more per m² than the budget, ₱15,000.00 on this order',
        'Tile adhesive: ₱20.00 less per bag than the budget, ₱400.00 on this order',
      ]);
    });
  });

  describe('the quantity', () => {
    const priced = { unitDifferenceMinor: 0 };

    it('says how much of the plan would be bought', () => {
      const fact = only({ items: [itemFit(priced)] });

      expect(fact.tone).toBe('plain');
      expect(fact.title).toBe('300 of the 620 m² planned would be bought');
      expect(fact.text).toBe('None of it is bought yet.');
      expect(
        only({ items: [itemFit({ ...priced, boughtQuantity: 120, quantityAfterOrder: 420 })] })
          .text,
      ).toBe('120 m² already bought or on order.');
    });

    it('warns when the order would buy more than was planned', () => {
      const fact = only({
        items: [itemFit({ ...priced, boughtQuantity: 400, quantityAfterOrder: 700 })],
      });

      expect(fact.tone).toBe('warning');
      expect(fact.title).toBe('700 m² would be bought, 80 m² more than planned');
      expect(fact.text).toBe('The budget planned 620 m². Already bought or on order: 400 m².');
    });

    it('says nothing about "1 of the 1 lot"', () => {
      const lot = itemFit({ ...priced, unit: 'lot', plannedQuantity: 1, quantityAfterOrder: 1 });

      expect(facts({ divisions: [], items: [lot] })).toEqual([]);
    });

    it('counts one planned item once when the order buys it on two lines', () => {
      const tiles = { ...priced, boughtQuantity: 400, quantityAfterOrder: 700 };
      const fact = only({ items: [itemFit(tiles), itemFit({ ...tiles, lineNumber: 2 })] });

      expect(fact.title).toBe('700 m² would be bought, 80 m² more than planned');
    });

    it('names only the items of several that would pass their plan', () => {
      const fact = only({
        items: [
          itemFit({ ...priced, quantityAfterOrder: 700 }),
          itemFit({ ...priced, lineNumber: 2, description: 'Grout', unit: 'bag' }),
        ],
      });

      expect(fact.title).toBe('1 of 2 items would pass the quantity planned');
      expect(fact.list).toEqual([
        'Floor tiles 60x60: 700 m² would be bought, 80 m² more than planned',
      ]);
    });
  });
});
