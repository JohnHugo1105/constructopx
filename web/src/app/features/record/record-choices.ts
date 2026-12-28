import { Params } from '@angular/router';
import { START_RECORDING } from '../../core/navigation/start-recording';
import { Permission } from '../../core/session/permissions';
import { IconName } from '../../shared/ui/icon/icon';

/** The page where something is recorded. */
export interface RecordTarget {
  readonly link: readonly unknown[];
  readonly queryParams?: Params;
}

/** One thing a person can record, in their words. */
export interface RecordChoice {
  readonly key: string;
  readonly icon: IconName;
  readonly title: string;
  readonly sub: string;
  /** Offered to anyone holding at least one of these. */
  readonly permissions: readonly string[];
  /** Belongs to one project: the panel asks which, unless it is already clear. */
  readonly target:
    | { readonly inProject: (projectId: string) => RecordTarget }
    | { readonly page: (can: (permission: string) => boolean) => RecordTarget };
}

/** What people record most days, first. */
export const RECORD_CHOICES: readonly RecordChoice[] = [
  {
    key: 'crew',
    icon: 'users',
    title: 'Today’s crew',
    sub: 'Who worked, and for how long',
    permissions: [Permission.attendanceWrite],
    target: { inProject: (id) => ({ link: ['/projects', id, 'team'] }) },
  },
  {
    key: 'delivery',
    icon: 'truck',
    title: 'A delivery',
    sub: 'What arrived, against the order',
    permissions: [Permission.receivingRecord, Permission.purchasingReceive],
    target: {
      page: (can) =>
        can(Permission.receivingRecord)
          ? { link: ['/receiving'] }
          : { link: ['/purchasing'], queryParams: { status: 'Approved' } },
    },
  },
  {
    key: 'report',
    icon: 'pencil',
    title: 'A site report',
    sub: 'Weather, people and work done',
    permissions: [Permission.diaryWrite],
    target: {
      inProject: (id) => ({ link: ['/projects', id, 'diary'], queryParams: START_RECORDING }),
    },
  },
  {
    key: 'progress',
    icon: 'sliders',
    title: 'Progress',
    sub: 'How much of each budget line is built',
    permissions: [Permission.progressWrite],
    target: { inProject: (id) => ({ link: ['/projects', id, 'progress'] }) },
  },
  {
    key: 'cost',
    icon: 'receipt',
    title: 'A cost or supplier bill',
    sub: 'Money spent on a project',
    permissions: [Permission.costsWrite],
    target: {
      inProject: (id) => ({ link: ['/projects', id, 'costs'], queryParams: START_RECORDING }),
    },
  },
  {
    key: 'payment',
    icon: 'payroll',
    title: 'A client payment',
    sub: 'Money received for a bill',
    permissions: [Permission.billingManage],
    target: { inProject: (id) => ({ link: ['/projects', id, 'billing'] }) },
  },
  {
    key: 'stock',
    icon: 'swap',
    title: 'Stock moved',
    sub: 'Tools and equipment that changed place',
    permissions: [Permission.inventoryManage],
    target: { page: () => ({ link: ['/stock'] }) },
  },
  {
    key: 'shop',
    icon: 'receipt',
    title: 'A shop job',
    sub: 'Work for a customer, and what they paid',
    permissions: [Permission.shopManage],
    target: { page: () => ({ link: ['/shop'], queryParams: START_RECORDING }) },
  },
  {
    key: 'task',
    icon: 'message',
    title: 'A task for someone',
    sub: 'It shows on their Today page',
    permissions: [Permission.tasksUse],
    target: { page: () => ({ link: ['/tasks'], queryParams: START_RECORDING }) },
  },
];

/** The project a page belongs to, read from its address ("/projects/7f1c…/costs"), or null. */
export function projectAt(path: string): string | null {
  const id = /^\/projects\/([^/]+)/.exec(path)?.[1];
  return id && id !== 'new' ? id : null;
}
