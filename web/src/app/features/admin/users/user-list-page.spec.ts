import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../../core/api/api-error';
import { SessionState } from '../../../core/session/session-state';
import { buttonNamed, settle, text, texts } from '../../../testing/dom';
import { signInForTest } from '../../../testing/session-fixture';
import { UserListPage } from './user-list-page';
import { UsersApi } from './users-api';
import { UserAccount } from './users.models';

type Call = (...args: unknown[]) => Observable<unknown>;

const user = (overrides: Partial<UserAccount> = {}): UserAccount => ({
  id: 'u2',
  username: 'manager',
  displayName: 'Marco Manager',
  email: null,
  roles: ['ProjectManager'],
  isActive: true,
  mustChangePassword: false,
  lastSignInUtc: '2026-11-02T00:05:00Z',
  version: 1,
  ...overrides,
});

async function open(accounts: readonly UserAccount[], api: Record<string, Mock<Call>> = {}) {
  const list = vi.fn<Call>(() => of(accounts));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: UsersApi, useValue: { list, ...api } },
    ],
  });
  const session = TestBed.inject(SessionState);
  await signInForTest(session, TestBed.inject(HttpTestingController));
  const fixture = TestBed.createComponent(UserListPage);
  await settle(fixture);
  const root = fixture.nativeElement as HTMLElement;
  const row = (name: string) =>
    Array.from(root.querySelectorAll<HTMLElement>('li.person')).find(
      (item) => text(item, '.person__name') === name,
    )!;
  const menuOf = async (name: string) => {
    row(name).querySelector<HTMLButtonElement>('app-menu button')!.click();
    await settle(fixture);
    return texts(row(name), '.menu__item');
  };
  return { fixture, root, list, session, row, menuOf };
}

describe('UserListPage', () => {
  it('shows who each person is and when they last signed in, and only a state worth saying', async () => {
    const { root, row } = await open([
      user(),
      user({
        id: 'u3',
        displayName: 'Vic Viewer',
        username: 'viewer',
        roles: ['Viewer'],
        isActive: false,
        mustChangePassword: true,
        lastSignInUtc: null,
      }),
    ]);

    expect(text(root, '#users-heading')).toBe('2 users');
    const marco = row('Marco Manager');
    expect(marco.querySelector('a')!.getAttribute('href')).toBe('/admin/users/u2/edit');
    expect(texts(marco, '.person__sub')).toEqual([
      'manager, Project Manager',
      'Last signed in 2 Nov 2026, 8:05 am',
    ]);
    expect(marco.querySelector('app-status-chip')).toBeNull();
    const vic = row('Vic Viewer');
    expect(text(vic, 'app-status-chip')).toBe('Turned off');
    expect(texts(vic, '.person__sub').slice(1)).toEqual([
      'Has not signed in yet',
      'Has a temporary password',
    ]);
  });

  it('never offers turning off your own account, and offers turning one on that is off', async () => {
    const me = { id: '', displayName: 'Me' };
    const first = await open([]);
    me.id = first.session.session()!.userId;
    TestBed.resetTestingModule();

    const { menuOf } = await open([
      user(me),
      user(),
      user({ id: 'u3', displayName: 'Vic Viewer', isActive: false }),
    ]);
    expect(await menuOf('Me')).toEqual(['Reset password']);
    expect(await menuOf('Marco Manager')).toEqual(['Reset password', 'Turn off account']);
    expect(await menuOf('Vic Viewer')).toEqual(['Reset password', 'Turn on account']);
  });

  it('turns an account off only after a confirmation, and says it plainly when the server refuses', async () => {
    const deactivate = vi.fn<Call>(() =>
      throwError(
        () =>
          new ApiError({
            status: 409,
            title: "That can't be done",
            detail: 'Someone has to be able to manage users.',
          }),
      ),
    );
    const { fixture, root, menuOf } = await open([user()], { deactivate });

    await menuOf('Marco Manager');
    buttonNamed(root, 'Turn off account').click();
    await settle(fixture);
    expect(text(root, 'app-confirm-dialog h2')).toBe('Turn off Marco Manager?');
    expect(deactivate).not.toHaveBeenCalled();

    buttonNamed(root.querySelector('app-confirm-dialog')!, 'Turn off account').click();
    await settle(fixture);
    expect(deactivate).toHaveBeenCalledWith('u2');
    expect(text(root, 'app-api-error-alert')).toContain('Someone has to be able to manage users.');
  });
});
