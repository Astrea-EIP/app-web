import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AccountError, AccountSession } from '../../auth/account.models';
import { AccountService, UnavailableAccountService } from '../../auth/account.service';
import { SessionService } from '../../auth/session.service';
import { FormControl } from '@angular/forms';
import { Auth, PASSWORD_MAX_LENGTH, birthDateValidator } from './auth';

describe('Auth', () => {
  let fixture: ComponentFixture<Auth>;
  let root: HTMLElement;
  let account: { login: ReturnType<typeof vi.fn>; register: ReturnType<typeof vi.fn> };

  async function setup(useReal = false) {
    account = { login: vi.fn(), register: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [Auth],
      providers: useReal ? [] : [{ provide: AccountService, useValue: account }],
    }).compileComponents();
    fixture = TestBed.createComponent(Auth);
    root = fixture.nativeElement;
    fixture.detectChanges();
  }

  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const field = (label: string): HTMLInputElement => {
    const labels = Array.from(root.querySelectorAll('label.field__label'));
    const l = labels.find((x) => x.textContent?.includes(label))!;
    return root.querySelector<HTMLInputElement>(`#${l.getAttribute('for')}`)!;
  };
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const blur = (input: HTMLInputElement) => {
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  const submit = () => {
    $('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  const switchTo = (label: string) => {
    const radio = Array.from(root.querySelectorAll<HTMLInputElement>('input[type=radio]')).find(
      (r) => r.closest('label')?.textContent?.includes(label),
    )!;
    radio.click();
    fixture.detectChanges();
  };
  const errors = () =>
    Array.from(root.querySelectorAll('.field__error, .consent__error')).map((e) =>
      e.textContent!.trim(),
    );
  const fillLogin = () => {
    type(field('Adresse e-mail'), 'camille@exemple.fr');
    type(field('Mot de passe'), 'secret');
  };
  const fillRegister = () => {
    type(field('Nom'), 'Camille Durand');
    type(field('Adresse e-mail'), 'camille@exemple.fr');
    type(field('Mot de passe'), 'motdepasse1');
    type(field('Date de naissance'), '1999-05-17');
    const consent = $<HTMLInputElement>('.consent__input');
    consent.click();
    fixture.detectChanges();
  };

  describe('segmented control', () => {
    beforeEach(() => setup());

    it('starts on login and switches to register and back', () => {
      expect($('h1').textContent).toContain('Bon retour sur Astrea');
      expect(root.querySelectorAll('app-text-field').length).toBe(2);

      switchTo('Créer un compte');
      expect($('h1').textContent).toContain('Créer votre compte Astrea');
      expect(root.querySelectorAll('app-text-field').length).toBe(4);
      expect($('.consent__input')).not.toBeNull();

      switchTo('Se connecter');
      expect($('h1').textContent).toContain('Bon retour sur Astrea');
      expect(root.querySelector('.consent__input')).toBeNull();
    });

    it('clears errors when switching', () => {
      submit();
      expect(errors().length).toBeGreaterThan(0);
      switchTo('Créer un compte');
      expect(errors()).toEqual([]);
    });

    it('empties the password when switching, in both directions', () => {
      type(field('Mot de passe'), 'secret');
      switchTo('Créer un compte');
      expect(field('Mot de passe').value).toBe('');
      type(field('Mot de passe'), 'motdepasse1');
      switchTo('Se connecter');
      expect(field('Mot de passe').value).toBe('');
    });

    it('does not offer a Google button', () => {
      expect(root.textContent).not.toContain('Google');
    });
  });

  describe('login validation', () => {
    beforeEach(() => setup());

    it('shows required errors on submit and does not call the service', async () => {
      submit();
      await fixture.whenStable();
      TestBed.inject(ApplicationRef).tick();
      expect(errors()).toEqual(['Indiquez votre adresse e-mail.', 'Indiquez votre mot de passe.']);
      expect(account.login).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(field('Adresse e-mail'));
    });

    it('flags an invalid e-mail once the field is left', () => {
      const email = field('Adresse e-mail');
      type(email, 'camille@');
      expect(errors()).toEqual([]);
      blur(email);
      expect(errors()[0]).toContain('ne semble pas valide');
      expect(email.getAttribute('aria-invalid')).toBe('true');
    });

    it('does not impose the strength rule on login', () => {
      account.login.mockReturnValue(of({ accessToken: 't' }));
      fillLogin();
      submit();
      expect(errors()).toEqual([]);
    });
  });

  describe('register validation', () => {
    beforeEach(async () => {
      await setup();
      switchTo('Créer un compte');
    });

    it('shows every required error on an empty submit, including consent', () => {
      submit();
      const list = errors();
      expect(list).toHaveLength(5);
      expect(list[0]).toBe('Indiquez votre nom.');
      expect(list[2]).toBe('Choisissez un mot de passe.');
      expect(list[3]).toBe('Indiquez votre date de naissance.');
      expect(list[4]).toContain('vous devez accepter');
      expect(account.register).not.toHaveBeenCalled();
    });

    it('rejects a weak password', () => {
      const password = field('Mot de passe');
      type(password, 'abc');
      blur(password);
      expect(errors()[0]).toContain('au moins une lettre et un chiffre');
      type(password, 'abcdefgh');
      expect(errors()[0]).toContain('au moins une lettre et un chiffre');
      type(password, 'abcdefg1');
      expect(errors()).toEqual([]);
    });

    it('rejects a name longer than 80 characters', () => {
      const name = field('Nom');
      type(name, 'a'.repeat(81));
      blur(name);
      expect(errors()[0]).toContain('80 caractères');
      type(name, 'a'.repeat(80));
      expect(errors()).toEqual([]);
    });

    it('rejects an e-mail longer than 254 characters', () => {
      const email = field('Adresse e-mail');
      type(email, `${'a'.repeat(250)}@b.fr`);
      blur(email);
      expect(errors()[0]).toContain('254 caractères');
    });

    it('rejects a password longer than 128 characters', () => {
      const password = field('Mot de passe');
      type(password, `${'a'.repeat(127)}12`);
      blur(password);
      expect(errors()[0]).toContain('128 caractères');
      type(password, `${'a'.repeat(126)}12`);
      expect(errors()).toEqual([]);
    });

    it('rejects a future birth date', () => {
      const date = field('Date de naissance');
      type(date, '2999-01-01');
      blur(date);
      expect(errors()[0]).toBe('La date de naissance doit être passée.');
    });

    it('asks for a year from 1900 when the date is too old', () => {
      const date = field('Date de naissance');
      type(date, '1850-01-01');
      blur(date);
      expect(errors()[0]).toBe('Indiquez une année à partir de 1900.');
    });

    it('tells a date that does not exist from one that is too old', () => {
      const control = (value: string) => new FormControl(value);
      expect(birthDateValidator(control('2023-02-30'))).toEqual({ birthDate: true });
      expect(birthDateValidator(control('14/07/1990'))).toEqual({ birthDate: true });
      expect(birthDateValidator(control('1899-12-31'))).toEqual({ birthDateTooOld: true });
      expect(birthDateValidator(control('1900-01-01'))).toBeNull();
    });

    it('requires consent with an icon and text', () => {
      fillRegister();
      $<HTMLInputElement>('.consent__input').click();
      fixture.detectChanges();
      submit();
      const error = $('.consent__error');
      expect(error.querySelector('svg')).not.toBeNull();
      expect(error.textContent).toContain('vous devez accepter');
      expect($('.consent__input').getAttribute('aria-invalid')).toBe('true');
      expect(account.register).not.toHaveBeenCalled();
    });
  });

  describe('submission', () => {
    beforeEach(() => setup());

    it('calls login with the form values and shows success', () => {
      account.login.mockReturnValue(of({ accessToken: 't' } satisfies AccountSession));
      fillLogin();
      submit();
      expect(account.login).toHaveBeenCalledWith({
        email: 'camille@exemple.fr',
        password: 'secret',
      });
      expect(root.textContent).toContain('Vous êtes connecté');
    });

    it('empties the password after a successful login, without showing errors', () => {
      account.login.mockReturnValue(of({ accessToken: 't' } satisfies AccountSession));
      fillLogin();
      submit();
      expect(field('Mot de passe').value).toBe('');
      expect(errors()).toEqual([]);
    });

    it('empties the password after a successful registration, without showing errors', () => {
      account.register.mockReturnValue(of({ accessToken: 't' }));
      switchTo('Créer un compte');
      fillRegister();
      submit();
      expect(field('Mot de passe').value).toBe('');
      expect(errors()).toEqual([]);
    });

    it('keeps the password after a failed login so it can be corrected', () => {
      account.login.mockReturnValue(throwError(() => new AccountError('invalid-credentials')));
      fillLogin();
      submit();
      expect(field('Mot de passe').value).toBe('secret');
    });

    it('selects the whole kept password when the field is focused again after a failure', () => {
      account.login.mockReturnValue(throwError(() => new AccountError('invalid-credentials')));
      fillLogin();
      submit();
      const input = field('Mot de passe');
      input.setSelectionRange(2, 2);
      input.focus();
      expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'secret'.length]);
    });

    it('selects the kept password at once when the login was sent from that field', () => {
      account.login.mockReturnValue(throwError(() => new AccountError('invalid-credentials')));
      fillLogin();
      const input = field('Mot de passe');
      input.focus();
      input.setSelectionRange(6, 6);
      submit();
      expect(document.activeElement).toBe(input);
      expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'secret'.length]);
    });

    it('forgets a click outside the fields before a keyboard focus', () => {
      account.login.mockReturnValue(throwError(() => new AccountError('invalid-credentials')));
      fillLogin();
      submit();
      const form = $('form');
      form.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      form.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      const input = field('Mot de passe');
      input.focus();
      const mouseup = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
      input.dispatchEvent(mouseup);
      expect(mouseup.defaultPrevented).toBe(false);
    });

    it('lists the password rule with the real maximum length', () => {
      switchTo('Créer un compte');
      expect(root.textContent).toContain(
        `8 à ${PASSWORD_MAX_LENGTH} caractères, avec au moins une lettre et un chiffre.`,
      );
    });

    it('stops selecting the password once it has been retyped', () => {
      account.login.mockReturnValue(throwError(() => new AccountError('invalid-credentials')));
      fillLogin();
      submit();
      const input = field('Mot de passe');
      type(input, 'nouveau');
      field('Adresse e-mail').focus();
      input.setSelectionRange(2, 2);
      input.focus();
      expect([input.selectionStart, input.selectionEnd]).toEqual([2, 2]);
    });

    it('does not select the password on focus before any failure', () => {
      fillLogin();
      const input = field('Mot de passe');
      input.setSelectionRange(2, 2);
      input.focus();
      expect([input.selectionStart, input.selectionEnd]).toEqual([2, 2]);
    });

    it('keeps the token in the session after a login', () => {
      account.login.mockReturnValue(of({ accessToken: 'jeton-login' } satisfies AccountSession));
      fillLogin();
      submit();
      expect(TestBed.inject(SessionService).accessToken()).toBe('jeton-login');
    });

    it('keeps the token in the session after a registration', () => {
      account.register.mockReturnValue(of({ accessToken: 'jeton-inscription' }));
      switchTo('Créer un compte');
      fillRegister();
      submit();
      expect(TestBed.inject(SessionService).accessToken()).toBe('jeton-inscription');
    });

    it('does not start a session when the login fails', () => {
      account.login.mockReturnValue(throwError(() => new AccountError('invalid-credentials')));
      fillLogin();
      submit();
      expect(TestBed.inject(SessionService).isAuthenticated()).toBe(false);
    });

    it('calls register with trimmed name and consent', () => {
      account.register.mockReturnValue(of({ accessToken: 't' }));
      switchTo('Créer un compte');
      fillRegister();
      submit();
      expect(account.register).toHaveBeenCalledWith({
        name: 'Camille Durand',
        email: 'camille@exemple.fr',
        password: 'motdepasse1',
        birthDate: '1999-05-17',
        consent: true,
      });
    });

    it('shows a loading state and blocks double submission', () => {
      const pending = new Subject<AccountSession>();
      account.login.mockReturnValue(pending as Observable<AccountSession>);
      fillLogin();
      submit();
      const button = $<HTMLButtonElement>('button[type=submit]');
      expect(button.getAttribute('aria-busy')).toBe('true');
      expect(button.textContent).toContain('Connexion en cours');
      submit();
      expect(account.login).toHaveBeenCalledTimes(1);
      pending.next({ accessToken: 't' });
      pending.complete();
      fixture.detectChanges();
      expect(button.getAttribute('aria-busy')).toBeNull();
    });

    it('shows a reassuring error alert when the service fails', () => {
      account.login.mockReturnValue(throwError(() => new AccountError('invalid-credentials')));
      fillLogin();
      submit();
      const alert = $('app-alert');
      expect(alert.getAttribute('role')).toBe('alert');
      expect(alert.textContent).toContain('E-mail ou mot de passe incorrect');
    });

    it('maps an unknown failure to a generic message', () => {
      account.login.mockReturnValue(throwError(() => new Error('boom')));
      fillLogin();
      submit();
      expect($('app-alert').textContent).toContain('Un problème est survenu');
    });
  });

  describe('default service', () => {
    beforeEach(() => setup(true));

    it('is the unavailable implementation and surfaces a typed error', () => {
      expect(TestBed.inject(AccountService)).toBeInstanceOf(UnavailableAccountService);
      fillLogin();
      submit();
      const alert = $('app-alert');
      expect(alert.classList).toContain('alert--error');
      expect(alert.textContent).toContain('ne sont pas encore disponibles');
    });
  });
});
