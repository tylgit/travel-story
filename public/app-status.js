// Display-only information. Recording, transcription and saved stories are unchanged.
(() => {
  const en = window.SS_LANG === 'en';
  document.querySelectorAll('[data-app-status]').forEach(footer => {
    footer.setAttribute('aria-label', en ? 'App version and audio information' : '앱 버전과 음성 안내');
    footer.querySelector('[data-app-version]').textContent = en
      ? 'App version: 2026-12-23 · v20' : '앱 버전: 2026-12-23 · 20판';
    footer.querySelector('[data-app-voice]').textContent = en
      ? 'Audio: recordings of your own voice' : '음성: 직접 녹음한 내 목소리';
    footer.querySelector('[data-app-stt]').textContent = en
      ? 'Transcription: OpenAI. Sign-up and number entry use device speech recognition.'
      : '받아쓰기: OpenAI · 가입·번호 입력은 기기 음성 인식';
  });
})();
