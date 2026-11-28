import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { DocsPortal } from "./components/DocsPortal.tsx";
import { I18nProvider } from "./i18n/I18nContext.tsx";
import { isDocsPathname } from "./lib/appRoute.ts";

const rootEl = document.getElementById("root");
if (rootEl) {
  const showDocs = isDocsPathname(window.location.pathname);
  createRoot(rootEl).render(
    <StrictMode>
      <I18nProvider>
        {showDocs ? <DocsPortal /> : <App />}
      </I18nProvider>
    </StrictMode>,
  );
}
