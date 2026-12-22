import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { shellui } from '@shellui/sdk';
import { LangProvider, getLangFromSettings } from '@/contexts/LangContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { getAppearanceFromSettings, applyThemeToDocument } from '@/lib/theme';
import { isEmbeddedInShell } from '@/lib/embed';
import {
  isAllowedParentOrigin,
  loadRuntimeParentOrigins,
  readEmbeddingParentOrigin,
} from '@/lib/parentOrigin';
import { StandaloneNotice } from '@/components/StandaloneNotice';
import { App } from '@/App';
import i18n, { i18nInit } from '@/i18n';
import '@/index.css';

function showStandaloneNotice(): void {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <StandaloneNotice />
    </StrictMode>,
  );
}

export async function bootstrap(): Promise<void> {
  await i18nInit;

  const embedded = isEmbeddedInShell();
  const parentOrigin = embedded ? readEmbeddingParentOrigin() : null;
  const extra = embedded && !import.meta.env.DEV ? await loadRuntimeParentOrigins() : [];
  if (!embedded || !isAllowedParentOrigin(parentOrigin, extra)) {
    await i18n.changeLanguage(i18n.language || 'en');
    showStandaloneNotice();
    return;
  }

  await shellui.init();
  const initialLang = getLangFromSettings(shellui.initialSettings) || i18n.language || 'en';
  await i18n.changeLanguage(initialLang);
  const initialTheme = getAppearanceFromSettings(shellui.initialSettings);
  applyThemeToDocument(initialTheme);

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <ThemeProvider initialAppearance={initialTheme}>
          <LangProvider>
            <App />
          </LangProvider>
        </ThemeProvider>
      </BrowserRouter>
    </StrictMode>,
  );
}
