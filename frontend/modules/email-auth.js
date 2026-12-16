/* BankNews: pochta va parol bilan kirish / ro'yxatdan o'tish (Firebase Email/Password).
 *
 * Login yadrosi (Firebase SDK yuklash, sessiya, serverda tekshirish) auth-client.js da.
 * Bu modul faqat quyidagilarni boshqaradi:
 *   - kirish oynasidagi pochta formasi (formHTML)
 *   - pochtani tasdiqlash eslatmasi profil sahifasida (verifyNoticeHTML)
 *   - Firebase xato kodlarini foydalanuvchiga tushunarli matnga aylantirish
 * Telegram ichida ishlatilmaydi — u yerda kirish avtomatik (Telegram orqali).
 *
 * Firebase Console'da Authentication → Sign-in method → Email/Password yoqilgan bo'lishi kerak,
 * aks holda foydalanuvchi "Pochta orqali kirish hozircha yoqilmagan" xabarini ko'radi.
 */
(function () {
  'use strict';

  const MIN_PASSWORD = 8;
  const MAX_NAME = 40;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const TEXT = {
    uz: {
      open: 'Pochta bilan kirish',
      back: '← Boshqa usullar',
      login: 'Kirish',
      register: "Ro'yxatdan o'tish",
      name: 'Ismingiz',
      email: 'Pochta',
      password: 'Parol',
      passHint: `Kamida ${MIN_PASSWORD} ta belgi`,
      forgot: 'Parolni unutdingizmi?',
      showPass: "Parolni ko'rsatish",
      busy: 'Kuting...',
      okLogin: '✅ Muvaffaqiyatli kirdingiz!',
      okRegister: "✅ Ro'yxatdan o'tdingiz! Tasdiqlash xati pochtangizga yuborildi",
      resetSent: "Agar bu pochta ro'yxatdan o'tgan bo'lsa, parolni tiklash xati yuborildi. Pochtangizni (va «Spam» papkasini) tekshiring.",
      needEmail: 'Pochta manzilini kiriting',
      badEmail: "Pochta manzili noto'g'ri. Masalan: ism@gmail.com",
      needPass: 'Parolni kiriting',
      shortPass: `Parol kamida ${MIN_PASSWORD} ta belgidan iborat bo'lsin`,
      needName: 'Ismingizni kiriting',
      verifyTitle: 'Pochtangizni tasdiqlang',
      verifyBody: 'ga tasdiqlash xatini yubordik. Xatdagi havolani bosing, keyin «Tasdiqladim» tugmasini bosing.',
      resend: 'Xatni qayta yuborish',
      recheck: 'Tasdiqladim',
      resent: 'Tasdiqlash xati qayta yuborildi',
      verified: '✅ Pochta tasdiqlandi',
      notYet: "Pochta hali tasdiqlanmagan. Xatdagi havolani bosing",
      errInUse: "Bu pochta bilan hisob allaqachon bor. «Kirish» bo'limidan kiring yoki Google orqali kiring.",
      errCredential: "Pochta yoki parol noto'g'ri. Agar avval Google orqali kirgan bo'lsangiz, Google tugmasidan foydalaning.",
      errWeak: `Parol juda oddiy. Kamida ${MIN_PASSWORD} ta belgi, harf va raqam ishlating.`,
      errDisabled: 'Bu hisob bloklangan. Yordam uchun bot orqali murojaat qiling.',
      errTooMany: "Juda ko'p urinish bo'ldi. Bir necha daqiqadan keyin qayta urinib ko'ring.",
      errNetwork: 'Internet aloqasini tekshiring va qayta urinib ko\'ring.',
      errNotEnabled: 'Pochta orqali kirish hozircha yoqilmagan. Google orqali kiring.',
      errLoad: 'Kirish moduli yuklanmadi. Internetni tekshiring.',
      errGeneric: "Amal bajarilmadi. Qayta urinib ko'ring.",
    },
    ru: {
      open: 'Войти по почте',
      back: '← Другие способы',
      login: 'Вход',
      register: 'Регистрация',
      name: 'Ваше имя',
      email: 'Почта',
      password: 'Пароль',
      passHint: `Минимум ${MIN_PASSWORD} символов`,
      forgot: 'Забыли пароль?',
      showPass: 'Показать пароль',
      busy: 'Подождите...',
      okLogin: '✅ Вы успешно вошли!',
      okRegister: '✅ Вы зарегистрированы! Письмо для подтверждения отправлено на почту',
      resetSent: 'Если эта почта зарегистрирована, письмо для сброса пароля отправлено. Проверьте почту (и папку «Спам»).',
      needEmail: 'Введите почту',
      badEmail: 'Неверный адрес почты. Например: name@gmail.com',
      needPass: 'Введите пароль',
      shortPass: `Пароль должен содержать минимум ${MIN_PASSWORD} символов`,
      needName: 'Введите имя',
      verifyTitle: 'Подтвердите почту',
      verifyBody: '— мы отправили письмо. Нажмите ссылку в письме, затем «Подтвердил».',
      resend: 'Отправить ещё раз',
      recheck: 'Подтвердил',
      resent: 'Письмо отправлено повторно',
      verified: '✅ Почта подтверждена',
      notYet: 'Почта ещё не подтверждена. Нажмите ссылку в письме',
      errInUse: 'Аккаунт с этой почтой уже есть. Войдите во вкладке «Вход» или через Google.',
      errCredential: 'Неверная почта или пароль. Если вы входили через Google, используйте кнопку Google.',
      errWeak: `Слишком простой пароль. Минимум ${MIN_PASSWORD} символов, буквы и цифры.`,
      errDisabled: 'Аккаунт заблокирован. Обратитесь в поддержку через бота.',
      errTooMany: 'Слишком много попыток. Попробуйте через несколько минут.',
      errNetwork: 'Проверьте подключение к интернету.',
      errNotEnabled: 'Вход по почте пока не включён. Войдите через Google.',
      errLoad: 'Модуль входа не загрузился. Проверьте интернет.',
      errGeneric: 'Не удалось выполнить. Попробуйте ещё раз.',
    },
    en: {
      open: 'Continue with email',
      back: '← Other options',
      login: 'Sign in',
      register: 'Sign up',
      name: 'Your name',
      email: 'Email',
      password: 'Password',
      passHint: `At least ${MIN_PASSWORD} characters`,
      forgot: 'Forgot password?',
      showPass: 'Show password',
      busy: 'Please wait...',
      okLogin: '✅ Signed in!',
      okRegister: '✅ Account created! A verification email has been sent',
      resetSent: 'If this email is registered, a password reset link has been sent. Check your inbox (and Spam).',
      needEmail: 'Enter your email',
      badEmail: 'Invalid email address. Example: name@gmail.com',
      needPass: 'Enter your password',
      shortPass: `Password must be at least ${MIN_PASSWORD} characters`,
      needName: 'Enter your name',
      verifyTitle: 'Verify your email',
      verifyBody: '— we sent a verification email. Open the link, then tap «I verified».',
      resend: 'Resend email',
      recheck: 'I verified',
      resent: 'Verification email sent again',
      verified: '✅ Email verified',
      notYet: 'Email is not verified yet. Open the link in the email',
      errInUse: 'An account with this email already exists. Sign in instead, or use Google.',
      errCredential: 'Wrong email or password. If you used Google before, use the Google button.',
      errWeak: `Password is too weak. Use at least ${MIN_PASSWORD} characters with letters and digits.`,
      errDisabled: 'This account is disabled. Contact support via the bot.',
      errTooMany: 'Too many attempts. Try again in a few minutes.',
      errNetwork: 'Check your internet connection and try again.',
      errNotEnabled: 'Email sign-in is not enabled yet. Use Google.',
      errLoad: 'Sign-in module failed to load. Check your internet.',
      errGeneric: 'Something went wrong. Please try again.',
    },
  };

  const lang = () => {
    const l = (window.__BN_STATE || {}).LANG;
    return TEXT[l] ? l : 'uz';
  };
  const t = (key) => TEXT[lang()][key] || TEXT.uz[key] || key;
  const escHTML = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const toast = (msg, opts) => { if (typeof window.showToast === 'function') window.showToast(msg, opts); };
  const haptic = (...args) => { if (typeof window.haptic === 'function') { try { window.haptic(...args); } catch (_) { /* ixtiyoriy */ } } };

  // Firebase xato kodlari → foydalanuvchi uchun matn. Firebase'ning inglizcha matni hech qachon ko'rsatilmaydi.
  function errorText(error) {
    const code = (error && error.code) || '';
    switch (code) {
      case 'auth/email-already-in-use':
      case 'auth/credential-already-in-use':
        return t('errInUse');
      case 'auth/invalid-email':
        return t('badEmail');
      case 'auth/missing-password':
        return t('needPass');
      case 'auth/wrong-password':
      case 'auth/user-not-found':
      case 'auth/invalid-credential':
      case 'auth/invalid-login-credentials':
        return t('errCredential');
      case 'auth/weak-password':
      case 'auth/password-does-not-meet-requirements':
        return t('errWeak');
      case 'auth/user-disabled':
        return t('errDisabled');
      case 'auth/too-many-requests':
        return t('errTooMany');
      case 'auth/network-request-failed':
        return t('errNetwork');
      case 'auth/operation-not-allowed':
      case 'auth/admin-restricted-operation':
        return t('errNotEnabled');
      default:
        // loadFirebase() SDK yuklanmasa NetError qaytaradi (o'zbekcha matn bilan)
        if (window.NetError && error instanceof window.NetError) return error.message || t('errLoad');
        return t('errGeneric');
    }
  }

  // ── Forma HTML ──
  // Kirish oynasida Google/Apple tugmalaridan keyin chiziladi. Boshida faqat "Pochta bilan kirish"
  // tugmasi ko'rinadi; bosilganda forma ochiladi va boshqa tugmalar yashiriladi.
  function formHTML() {
    if (window.IN_TG) return '';
    return `
    <button type="button" class="auth-email" data-em-open>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
      ${escHTML(t('open'))}
    </button>
    <form class="em-form" data-em-form data-mode="login" novalidate hidden>
      <button type="button" class="em-back" data-em-back>${escHTML(t('back'))}</button>
      <div class="em-tabs" role="tablist">
        <button type="button" class="em-tab" role="tab" data-em-mode="login" aria-selected="true">${escHTML(t('login'))}</button>
        <button type="button" class="em-tab" role="tab" data-em-mode="register" aria-selected="false">${escHTML(t('register'))}</button>
      </div>
      <label class="em-field" data-em-only="register" hidden>
        <span class="em-label">${escHTML(t('name'))}</span>
        <input class="em-input" name="fullName" type="text" autocomplete="name" maxlength="${MAX_NAME}">
      </label>
      <label class="em-field">
        <span class="em-label">${escHTML(t('email'))}</span>
        <input class="em-input" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="ism@gmail.com">
      </label>
      <div class="em-field">
        <label class="em-label" for="emPassword">${escHTML(t('password'))}</label>
        <div class="em-pass">
          <input class="em-input" id="emPassword" name="password" type="password" autocomplete="current-password">
          <button type="button" class="em-eye" data-em-eye aria-label="${escHTML(t('showPass'))}" aria-pressed="false">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>
        <span class="em-hint" data-em-only="register" hidden>${escHTML(t('passHint'))}</span>
      </div>
      <div class="em-msg" data-em-msg role="alert" aria-live="polite"></div>
      <button type="submit" class="em-submit" data-em-submit>${escHTML(t('login'))}</button>
      <button type="button" class="em-link" data-em-forgot>${escHTML(t('forgot'))}</button>
    </form>`;
  }

  // Pochta + parol bilan kirgan, lekin pochtasini hali tasdiqlamagan foydalanuvchi uchun eslatma.
  // Admin huquqi faqat tasdiqlangan pochtaga beriladi (serverda tekshiriladi).
  function verifyNoticeHTML(user, extraClass) {
    if (!user || user.provider !== 'password' || user.email_verified) return '';
    return `<div class="em-verify${extraClass ? ' ' + extraClass : ''}" role="status">
      <b>✉️ ${escHTML(t('verifyTitle'))}</b><br>
      <b>${escHTML(user.email || '')}</b> ${escHTML(t('verifyBody'))}
      <div class="em-verify-btns">
        <button type="button" class="em-primary" data-em-recheck>${escHTML(t('recheck'))}</button>
        <button type="button" data-em-resend>${escHTML(t('resend'))}</button>
      </div>
    </div>`;
  }

  // ── Forma holati ──
  function setMode(form, mode) {
    form.dataset.mode = mode;
    form.querySelectorAll('[data-em-mode]').forEach((tab) => {
      tab.setAttribute('aria-selected', String(tab.dataset.emMode === mode));
    });
    form.querySelectorAll('[data-em-only]').forEach((el) => { el.hidden = el.dataset.emOnly !== mode; });
    form.querySelector('[data-em-forgot]').hidden = mode !== 'login';
    form.querySelector('[data-em-submit]').textContent = t(mode === 'register' ? 'register' : 'login');
    // Parol menejeri to'g'ri ishlashi uchun: ro'yxatdan o'tishda yangi parol taklif qiladi
    form.elements.password.setAttribute('autocomplete', mode === 'register' ? 'new-password' : 'current-password');
    showMessage(form, '');
  }

  function showMessage(form, text, kind) {
    const box = form.querySelector('[data-em-msg]');
    box.textContent = text || '';
    box.className = 'em-msg' + (text ? (kind === 'ok' ? ' ok' : ' err') : '');
    form.querySelectorAll('.em-input').forEach((input) => input.removeAttribute('aria-invalid'));
  }

  function fail(form, text, fieldName) {
    showMessage(form, text, 'err');
    const field = fieldName && form.elements[fieldName];
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
    haptic('notify', 'error');
  }

  function setBusy(form, busy) {
    const submit = form.querySelector('[data-em-submit]');
    submit.disabled = busy;
    submit.setAttribute('aria-busy', String(busy));
    submit.textContent = busy ? t('busy') : t(form.dataset.mode === 'register' ? 'register' : 'login');
    form.querySelector('[data-em-forgot]').disabled = busy;
  }

  async function firebaseAuth() {
    await window.loadFirebase();
    if (!window._fbAuth) throw new Error('firebase-auth-missing');
    return window._fbAuth;
  }

  function finishLogin(message) {
    if (typeof window.closeAuthModal === 'function') window.closeAuthModal();
    haptic('notify', 'success');
    toast(message, { ms: 4500 });
  }

  // ── Kirish / ro'yxatdan o'tish ──
  async function submit(form) {
    const mode = form.dataset.mode === 'register' ? 'register' : 'login';
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const name = form.elements.fullName.value.trim().slice(0, MAX_NAME);

    if (mode === 'register' && !name) return fail(form, t('needName'), 'name');
    if (!email) return fail(form, t('needEmail'), 'email');
    if (!EMAIL_RE.test(email)) return fail(form, t('badEmail'), 'email');
    if (!password) return fail(form, t('needPass'), 'password');
    if (mode === 'register' && password.length < MIN_PASSWORD) return fail(form, t('shortPass'), 'password');

    showMessage(form, '');
    setBusy(form, true);
    try {
      const auth = await firebaseAuth();
      if (mode === 'register') {
        const cred = await auth.createUserWithEmailAndPassword(email, password);
        await cred.user.updateProfile({ displayName: name });
        // Tasdiqlash xati yuborilmasa ham ro'yxatdan o'tish bekor qilinmaydi —
        // profil sahifasida "Xatni qayta yuborish" tugmasi bor
        try { await cred.user.sendEmailVerification(); } catch (_) { /* keyinroq qayta yuboriladi */ }
        // Ism ID tokenga tushishi va serverdagi profil yangilanishi uchun
        if (typeof window.refreshFirebaseUser === 'function') {
          window.refreshFirebaseUser().catch(() => {});
        }
        finishLogin(t('okRegister'));
      } else {
        await auth.signInWithEmailAndPassword(email, password);
        finishLogin(t('okLogin'));
      }
      form.elements.password.value = '';
    } catch (error) {
      const field = /email/.test(error && error.code) ? 'email' : (/password|credential/.test(error && error.code) ? 'password' : null);
      fail(form, errorText(error), field);
    } finally {
      setBusy(form, false);
    }
  }

  async function resetPassword(form) {
    const email = form.elements.email.value.trim();
    if (!email) return fail(form, t('needEmail'), 'email');
    if (!EMAIL_RE.test(email)) return fail(form, t('badEmail'), 'email');
    setBusy(form, true);
    try {
      const auth = await firebaseAuth();
      await auth.sendPasswordResetEmail(email);
      showMessage(form, t('resetSent'), 'ok');
    } catch (error) {
      // Mavjud bo'lmagan pochta uchun ham bir xil javob — kimdir ro'yxatdan o'tganini bilib bo'lmasin
      if (error && error.code === 'auth/user-not-found') showMessage(form, t('resetSent'), 'ok');
      else fail(form, errorText(error), 'email');
    } finally {
      setBusy(form, false);
    }
  }

  async function resendVerification(button) {
    const user = window.fbUser;
    if (!user) return;
    button.disabled = true;
    try {
      await user.sendEmailVerification();
      toast(t('resent'));
    } catch (error) {
      toast(errorText(error), { kind: 'warn', ms: 4500 });
    } finally {
      // Ketma-ket bosib, Firebase limitiga tushib qolmaslik uchun
      setTimeout(() => { button.disabled = false; }, 30000);
    }
  }

  async function recheckVerification(button) {
    if (typeof window.refreshFirebaseUser !== 'function') return;
    button.disabled = true;
    try {
      const user = await window.refreshFirebaseUser();
      if (user && user.emailVerified) { haptic('notify', 'success'); toast(t('verified')); }
      else toast(t('notYet'), { kind: 'warn', ms: 4500 });
    } catch (error) {
      toast(errorText(error), { kind: 'warn', ms: 4500 });
    } finally {
      button.disabled = false;
    }
  }

  // ── Hodisalar (delegatsiya: forma kirish oynasi har safar qayta chizilishi mumkin) ──
  document.addEventListener('click', (event) => {
    const target = event.target.closest && event.target.closest(
      '[data-em-open],[data-em-back],[data-em-mode],[data-em-eye],[data-em-forgot],[data-em-resend],[data-em-recheck]'
    );
    if (!target) return;
    const form = target.closest('[data-em-form]');
    const box = target.closest('.auth-btns');

    if (target.matches('[data-em-open]') && box) {
      haptic('impact', 'light');
      box.classList.add('em-open');
      const opened = box.querySelector('[data-em-form]');
      opened.hidden = false;
      opened.elements.email.focus();
    } else if (target.matches('[data-em-back]') && box && form) {
      box.classList.remove('em-open');
      form.hidden = true;
      showMessage(form, '');
      box.querySelector('[data-em-open]').focus();
    } else if (target.matches('[data-em-mode]') && form) {
      setMode(form, target.dataset.emMode);
      (target.dataset.emMode === 'register' ? form.elements.fullName : form.elements.email).focus();
    } else if (target.matches('[data-em-eye]') && form) {
      const input = form.elements.password;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      target.setAttribute('aria-pressed', String(show));
    } else if (target.matches('[data-em-forgot]') && form) {
      resetPassword(form);
    } else if (target.matches('[data-em-resend]')) {
      resendVerification(target);
    } else if (target.matches('[data-em-recheck]')) {
      recheckVerification(target);
    }
  });

  document.addEventListener('submit', (event) => {
    const form = event.target.closest && event.target.closest('[data-em-form]');
    if (!form) return;
    event.preventDefault();
    if (form.querySelector('[data-em-submit]').disabled) return;
    submit(form);
  });

  window.BankNewsEmailAuth = Object.freeze({ formHTML, verifyNoticeHTML, errorText });
})();
