import { TestBed } from '@angular/core/testing';
import { buttonNamed, settle, text, texts } from '../../../testing/dom';
import { budgetLineFixture } from '../testing/costing-fixtures';
import { lineFacts } from './line-facts';
import { LinePanel } from './line-panel';

const line = budgetLineFixture({ remarks: null, subProjectName: null });
const facts = lineFacts(line, 'PHP', [
  ['Supplier', 'Visayas Steel'],
  ['Bill number', null],
]);

async function open(inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(LinePanel);
  const all = { title: 'Rebar 16 mm', facts, noun: 'budget line', ...inputs };
  for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('lineFacts', () => {
  it('puts the amounts first, with the total marked, and leaves out what was not filled in', () => {
    const labels = facts.map((fact) => fact.label);

    expect(labels.slice(0, 5)).toEqual(['Quantity', 'Unit cost', 'Before VAT', 'VAT', 'Total']);
    expect(facts.filter((fact) => fact.total).map((fact) => fact.label)).toEqual(['Total']);
    expect(labels).toContain('Supplier');
    expect(labels).not.toContain('Bill number');
    expect(labels).not.toContain('Remarks');
  });
});

describe('LinePanel', () => {
  it('reads as a list of facts, with no buttons for someone who can only look', async () => {
    const { root } = await open();

    expect(text(root, 'h2')).toBe('Rebar 16 mm');
    expect(texts(root, '.sum-list dt')).toEqual(facts.map((fact) => fact.label));
    expect(text(root, '.sum-list__total dt')).toBe('Total');
    expect(root.querySelector('.dialog-actions')).toBeNull();
  });

  it('names what its buttons change, and says why something cannot be changed here', async () => {
    const { fixture, root } = await open({ canEdit: true, canVoid: true });
    const edit = vi.fn();
    const voided = vi.fn();
    fixture.componentInstance.edit.subscribe(edit);
    fixture.componentInstance.voided.subscribe(voided);

    buttonNamed(root, 'Edit budget line').click();
    buttonNamed(root, 'Void budget line').click();
    expect(edit).toHaveBeenCalledTimes(1);
    expect(voided).toHaveBeenCalledTimes(1);

    const locked = await open({ note: 'Made by payroll: correct it in Payroll.' });
    expect(text(locked.root, '.note')).toBe('Made by payroll: correct it in Payroll.');
  });
});
