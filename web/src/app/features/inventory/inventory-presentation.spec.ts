import {
  CATEGORY_FILTERS,
  balanceLabel,
  balanceName,
  categoryFilterLabel,
  categoryRules,
  formatQuantity,
  isSinglePiece,
  itemWords,
  placesWords,
  quantityWithUnit,
} from './inventory-presentation';
import { onProject, warehouse } from './inventory.fixtures';

describe('categoryRules: single pieces and counted tools', () => {
  it('makes a tool counted: the serial number is optional and the person types the quantity', () => {
    expect(categoryRules('Tool')).toEqual({
      singlePiece: false,
      serialRequired: false,
      fixedQuantity: null,
    });
    expect(isSinglePiece('Tool')).toBe(false);
  });

  it.each(['Equipment', 'Machinery'] as const)(
    'makes %s a single piece: serial number required, quantity fixed at 1',
    (category) => {
      expect(categoryRules(category)).toEqual({
        singlePiece: true,
        serialRequired: true,
        fixedQuantity: 1,
      });
      expect(isSinglePiece(category)).toBe(true);
    },
  );

  it('asks for nothing special before a category is chosen', () => {
    expect(categoryRules(null)).toEqual({
      singlePiece: false,
      serialRequired: false,
      fixedQuantity: null,
    });
  });
});

describe('an item in a row', () => {
  const item = {
    category: 'Machinery',
    status: 'Active',
    brand: 'Komatsu',
    serialNumber: 'PC200-8',
  } as const;

  it('says what it is, and its state only when it is retired', () => {
    expect(itemWords(item)).toBe('Machinery, Komatsu, serial PC200-8');
    expect(itemWords({ ...item, brand: null, serialNumber: null })).toBe('Machinery');
    expect(itemWords({ ...item, status: 'Retired' })).toBe(
      'Machinery, Komatsu, serial PC200-8, retired',
    );
  });

  it('says where the pieces are, or that there are none', () => {
    expect(placesWords([warehouse(14), onProject(10)])).toBe(
      'Warehouse 14, Riverside Residences 10',
    );
    expect(placesWords([])).toBe('No stock anywhere');
  });
});

describe('quantities and places', () => {
  it('writes quantities plainly, with thousands separated and at most four decimals', () => {
    expect(formatQuantity(14)).toBe('14');
    expect(formatQuantity(2.5)).toBe('2.5');
    expect(formatQuantity(1200)).toBe('1,200');
    expect(formatQuantity(0.3333)).toBe('0.3333');
  });

  it('puts the unit after the number', () => {
    expect(quantityWithUnit(14, 'pc')).toBe('14 pc');
    expect(quantityWithUnit(1, '')).toBe('1');
  });

  it('names a balance by its place, and the compact chip reads "Warehouse 14"', () => {
    expect(balanceName(warehouse(14))).toBe('Warehouse');
    expect(balanceLabel(warehouse(14))).toBe('Warehouse 14');
    expect(balanceLabel(onProject(10))).toBe('Riverside Residences 10');
  });

  it('labels the category chips in the words people use', () => {
    expect(CATEGORY_FILTERS.map(categoryFilterLabel)).toEqual([
      'All',
      'Tools',
      'Equipment',
      'Machinery',
      'Consumables',
    ]);
  });
});
