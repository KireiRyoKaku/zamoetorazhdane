import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const GTM_CONTAINER_ID = "GTM-W9WM9W34";
const GTM_SCRIPT_ID = "google-tag-manager";
const CONSENT_STORAGE_KEY = "cookieConsent";
const EMPTY_CONSENT = {
  analytics: false,
  marketing: false,
  preferences: false,
};
const consentButtonClassName =
  "inline-flex min-h-12 items-center justify-center rounded-2xl bg-fourth px-4 py-3 text-center font-rocaTwoRegular text-sm font-bold text-white shadow-lg transition-colors hover:bg-fourth/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-fourth/40";

const getConsentSignals = (consent) => ({
  analytics_storage: consent.analytics ? "granted" : "denied",
  ad_storage: consent.marketing ? "granted" : "denied",
  ad_user_data: consent.marketing ? "granted" : "denied",
  ad_personalization: consent.marketing ? "granted" : "denied",
  functionality_storage: consent.preferences ? "granted" : "denied",
  personalization_storage: consent.preferences ? "granted" : "denied",
  security_storage: "granted",
});

const setGtmConsent = (consent) => {
  if (typeof window.gtag === "function") {
    window.gtag("consent", "update", getConsentSignals(consent));
  }
};

const loadGoogleTagManager = (consent) => {
  window.dataLayer = window.dataLayer || [];
  window.gtag =
    window.gtag ||
    function gtag() {
      window.dataLayer.push(arguments);
    };

  if (document.getElementById(GTM_SCRIPT_ID)) {
    setGtmConsent(consent);
    return;
  }

  window.gtag("consent", "default", {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    functionality_storage: "denied",
    personalization_storage: "denied",
    security_storage: "granted",
  });
  window.gtag("js", new Date());
  window.gtag("consent", "update", getConsentSignals(consent));

  const script = document.createElement("script");
  script.id = GTM_SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`;
  script.onerror = () => {
    console.error("Google Tag Manager failed to load.");
    script.remove();
  };
  document.head.appendChild(script);
};

const parseSavedConsent = (savedConsent) => {
  if (savedConsent === "accepted") {
    return { ...EMPTY_CONSENT, analytics: true };
  }
  if (savedConsent === "declined") return { ...EMPTY_CONSENT };

  if (savedConsent) {
    try {
      const parsed = JSON.parse(savedConsent);
      if (parsed?.version === 1 && parsed.categories) {
        return {
          analytics: parsed.categories.analytics === true,
          marketing: parsed.categories.marketing === true,
          preferences: parsed.categories.preferences === true,
        };
      }
    } catch (error) {
      console.error("Unable to parse saved cookie consent:", error);
    }
    console.warn("Saved cookie consent has an unsupported format.");
  }

  return null;
};

const CookieConsent = ({
  isOpen,
  onClose,
  onConsentChange,
  onInitialPrompt,
}) => {
  const [consent, setConsent] = useState(null);
  const [draftConsent, setDraftConsent] = useState({ ...EMPTY_CONSENT });
  const [isCustomizing, setIsCustomizing] = useState(false);
  const dialogRef = useRef(null);
  const previouslyFocusedRef = useRef(null);

  useEffect(() => {
    try {
      const savedConsent = window.localStorage.getItem(CONSENT_STORAGE_KEY);
      const choice = parseSavedConsent(savedConsent);
      setConsent(choice);
      setDraftConsent(choice ?? { ...EMPTY_CONSENT });
      onConsentChange(choice);
      if (!choice) onInitialPrompt(true);
    } catch (error) {
      console.error("Unable to read cookie consent from local storage:", error);
      onConsentChange(null);
      onInitialPrompt(true);
    }
  }, [onConsentChange, onInitialPrompt]);

  useEffect(() => {
    if (consent?.analytics || consent?.marketing) {
      loadGoogleTagManager(consent);
    } else {
      setGtmConsent(consent ?? { ...EMPTY_CONSENT });
    }
  }, [consent]);

  useEffect(() => {
    if (!isOpen) return undefined;

    previouslyFocusedRef.current = document.activeElement;
    const dialog = dialogRef.current;
    const focusableElements = dialog?.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    );
    focusableElements?.[0]?.focus();
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key !== "Tab" || !dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      const firstElement = focusable[0];
      const lastElement = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      previouslyFocusedRef.current?.focus();
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      setDraftConsent(consent ?? { ...EMPTY_CONSENT });
      setIsCustomizing(false);
    }
  }, [isOpen, consent]);

  const saveConsent = (choice) => {
    try {
      window.localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({ version: 1, categories: choice }),
      );
    } catch (error) {
      console.error("Unable to save cookie consent to local storage:", error);
    }
    setConsent(choice);
    setDraftConsent(choice);
    onConsentChange(choice);
    setIsCustomizing(false);
    onClose();
  };

  const setCategoryConsent = (category, allowed) => {
    setDraftConsent((current) => ({ ...current, [category]: allowed }));
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-consent-title"
        aria-describedby="cookie-consent-description"
        className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 font-rocaTwoRegular text-fourth shadow-2xl sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Затвори"
          className="absolute right-4 top-4 rounded-full p-2 text-xl leading-none text-fourth/70 transition-colors hover:bg-primary hover:text-fourth focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-fourth/40"
        >
          <span aria-hidden="true">×</span>
        </button>
        <h2
          id="cookie-consent-title"
          className="mb-4 pr-8 text-2xl font-bold"
        >
          Настройки за бисквитки
        </h2>
        <p id="cookie-consent-description" className="mb-4 leading-relaxed">
          Използваме необходими технологии за работата на сайта. С ваше
          разрешение можем да използваме и аналитични, маркетингови и
          персонализиращи технологии. По избор можете да дадете или откажете
          съгласие за всяка категория.
        </p>
        <p className="mb-6 text-sm">
          Можете да промените избора си по всяко време чрез „Настройки за
          бисквитки“. Повече информация има в{" "}
          <Link
            to="/privacy-policy"
            onClick={onClose}
            className="font-bold underline underline-offset-2"
          >
            Политиката за поверителност
          </Link>
          .
        </p>

        {!isCustomizing ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() =>
                saveConsent({
                  analytics: true,
                  marketing: true,
                  preferences: true,
                })
              }
              className={consentButtonClassName}
            >
              Приемам всички
            </button>
            <button
              type="button"
              onClick={() => saveConsent({ ...EMPTY_CONSENT })}
              className={consentButtonClassName}
            >
              Отказвам всички
            </button>
            <button
              type="button"
              onClick={() => setIsCustomizing(true)}
              className="min-h-12 rounded-2xl border-2 border-fourth px-4 py-3 text-sm font-bold text-fourth transition-colors hover:bg-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-fourth/40 sm:col-span-2"
            >
              Персонализирай избора
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 rounded-xl bg-primary p-4">
              <div>
                <h3 className="font-bold">Необходими</h3>
                <p className="mt-1 text-sm">
                  Нужни са за основната работа и сигурността на сайта.
                </p>
              </div>
              <input
                type="checkbox"
                checked
                disabled
                aria-label="Необходимите технологии са винаги активни"
                className="mt-1 h-5 w-5 accent-fourth"
              />
            </div>
            {[
              {
                id: "analytics",
                title: "Аналитични / статистически",
                description:
                  "Google Analytics измерва използването на сайта, за да разбираме посещаемостта и да подобряваме съдържанието.",
              },
              {
                id: "marketing",
                title: "Маркетингови",
                description:
                  "Разрешават рекламни и маркетингови технологии, включително съответните сигнали към Google.",
              },
              {
                id: "preferences",
                title: "Предпочитания",
                description:
                  "Разрешават запазване на настройки и персонализиране на съдържанието.",
              },
            ].map((category) => (
              <label
                key={category.id}
                htmlFor={`cookie-${category.id}`}
                className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-fourth/20 p-4"
              >
                <span>
                  <span className="block font-bold">{category.title}</span>
                  <span className="mt-1 block text-sm">
                    {category.description}
                  </span>
                </span>
                <input
                  id={`cookie-${category.id}`}
                  type="checkbox"
                  checked={draftConsent[category.id]}
                  onChange={(event) =>
                    setCategoryConsent(category.id, event.target.checked)
                  }
                  className="mt-1 h-5 w-5 shrink-0 accent-fourth"
                />
              </label>
            ))}
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => saveConsent(draftConsent)}
                className={consentButtonClassName}
              >
                Запази избора
              </button>
              <button
                type="button"
                onClick={() => setIsCustomizing(false)}
                className="min-h-12 rounded-2xl border-2 border-fourth px-4 py-3 text-sm font-bold text-fourth transition-colors hover:bg-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-fourth/40"
              >
                Назад
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CookieConsent;
