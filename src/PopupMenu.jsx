import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { FaCookieBite } from "react-icons/fa";
import logoSmall from "./assets/pictures/PregurnataLogoPinkNoText.png";

// Logo animation: change the duration for speed and the end offset to move the
// lettering's final position along the SVG track.
const LOGO_ANIMATION_DURATION_MS = 2000;
const LOGO_TEXT_END_OFFSET = 300;
const HEADER_ANIMATION_DURATION_MS = 700;
const MENU_ANIMATION_DURATION_MS = 1000;
const cookieButtonClassName =
  "cookie-consent-pulse inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-3xl bg-fourth px-3 py-2 text-center font-rocaTwoRegular text-xl font-bold uppercase text-white shadow-lg transition-transform duration-700 ease-out hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-fourth/60 motion-reduce:transition-none motion-reduce:hover:scale-100 max-[359px]:gap-1 max-[359px]:px-1.5 max-[359px]:text-[0.6rem] lg:text-sm";

const links = [
  { label: "ЗА НАС", path: "/about" },
  { label: "СЪБИТИЯ", path: "/events" },
  {
    label: "УСЛУГИ",
    children: [
      { label: "СЕСИИ С ПСИХОЛОГ", path: "/katya" },
      { label: "МЕНТОРСКА ПРОГРАМА", path: "/mentoring" },
      { label: "КОНСУЛТАЦИЯ ПО ДЕТСКИ СЪН", path: "/anelia" },
    ],
  },
  { label: "ПАРТНЬОРИ", path: "/partners" },
  {
    label: "ПРАВНА ИНФОРМАЦИЯ",
    path: "/privacy-policy",
    also: ["/terms-of-service", "/cookie-policy"],
  },
];

const PopupMenu = ({
  onIntroComplete,
  onOpenCookieConsent,
  hasCookieConsentChoice,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [homeIntroStage, setHomeIntroStage] = useState(0);
  const logoTrackRef = useRef(null);
  const logoTextPathRef = useRef(null);
  const animationFrameRef = useRef(null);

  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  const startLogoAnimation = useCallback((onComplete) => {
    const track = logoTrackRef.current;
    const textPath = logoTextPathRef.current;
    if (!track || !textPath) {
      console.error("Unable to start logo animation: SVG elements are missing.");
      onComplete();
      return;
    }

    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    const endOffset = Math.min(LOGO_TEXT_END_OFFSET, track.getTotalLength());
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      textPath.setAttribute("startOffset", String(endOffset));
      onComplete();
      return;
    }

    const startOffset = track.getTotalLength();
    const duration = LOGO_ANIMATION_DURATION_MS;
    let startTime = null;

    textPath.setAttribute("startOffset", String(startOffset));
    const step = (timestamp) => {
      if (startTime === null) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      // Replace this easing curve to change how the lettering accelerates.
      const eased =
        progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;

      textPath.setAttribute(
        "startOffset",
        String(startOffset + (endOffset - startOffset) * eased),
      );

      if (progress < 1) {
        animationFrameRef.current = requestAnimationFrame(step);
      } else {
        animationFrameRef.current = null;
        onComplete();
      }
    };

    animationFrameRef.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let headerFrame;
    let headerTimer;
    let menuTimer;
    let assetTimeout;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setHomeIntroStage(3);
      startLogoAnimation(() => onIntroComplete(true));
      return undefined;
    }

    const assetsReady = Promise.allSettled([
      document.fonts?.load('700px "Magnolia Script"') ?? Promise.resolve(),
      new Promise((resolve, reject) => {
        const preload = new Image();
        preload.onload = resolve;
        preload.onerror = () => reject(new Error("Logo image failed to load."));
        preload.src = logoSmall;
      }),
    ]).then((results) => {
      results.forEach((result) => {
        if (result.status === "rejected") {
          console.error("Header animation asset failed to load:", result.reason);
        }
      });
    });
    const assetDeadline = new Promise((resolve) => {
      assetTimeout = window.setTimeout(() => {
        console.warn("Header animation assets did not load in time.");
        resolve();
      }, 4000);
    });
    const headerReady = new Promise((resolve) => {
      headerFrame = requestAnimationFrame(() => {
        headerFrame = requestAnimationFrame(() => {
          setHomeIntroStage(1);
          headerTimer = window.setTimeout(resolve, HEADER_ANIMATION_DURATION_MS);
        });
      });
    });

    Promise.all([headerReady, Promise.race([assetsReady, assetDeadline])]).then(() => {
      if (cancelled) return;
      window.clearTimeout(assetTimeout);
      setHomeIntroStage(2);
      startLogoAnimation(() => {
        if (cancelled) return;
        setHomeIntroStage(3);
        menuTimer = window.setTimeout(() => onIntroComplete(true), MENU_ANIMATION_DURATION_MS);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(headerFrame);
      window.clearTimeout(headerTimer);
      window.clearTimeout(menuTimer);
      window.clearTimeout(assetTimeout);
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [onIntroComplete, startLogoAnimation]);

  const isActive = (link) =>
    location.pathname === link.path ||
    link.also?.includes(location.pathname) ||
    (link.path === "/events" && location.pathname.startsWith("/events")) ||
    link.children?.some((child) => isActive(child));

  const go = (path) => {
    navigate(path);
    setIsOpen(false);
  };

  const openCookieConsent = () => {
    setIsOpen(false);
    onOpenCookieConsent();
  };

  // Link sizing: mobile py-3/text-xl controls row spacing and label size;
  // desktop text-base/lg:text-[15px]/xl:text-lg controls label size. Change the color classes
  // here to adjust normal/active link colors.
  const renderLink = (link, mobile) => {
    if (link.children) {
      return (
        <div
          key={link.label}
          className={`group relative ${
            mobile ? "flex flex-col" : "flex items-center"
          }`}
        >
          <button
            type="button"
            aria-haspopup="true"
            aria-expanded={isActive(link)}
            tabIndex={homeIntroStage < 3 || (mobile && !isOpen) ? -1 : undefined}
            className={`transition-colors duration-300 ${
              mobile
                ? "py-3 text-left text-xl"
                : "whitespace-nowrap text-base lg:text-[15px] xl:text-lg"
            } ${
              isActive(link)
                ? "text-fourth"
                : "text-fourth hover:text-fourth/30"
            }`}
          >
            {link.label}
          </button>
          <div
            className={`${
              mobile
                ? "ml-4 flex flex-col border-l border-gray-200 pl-4"
                : "invisible absolute left-1/2 top-full z-20 min-w-56 -translate-x-1/2 translate-y-2 rounded-xl bg-white p-2 opacity-0 shadow-lg transition-all duration-200 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100"
            }`}
          >
            {link.children.map((child) => renderLink(child, mobile))}
          </div>
        </div>
      );
    }

    return (
    <button
      key={link.path}
      type="button"
      onClick={() => go(link.path)}
      disabled={isActive(link)}
      tabIndex={homeIntroStage < 3 || (mobile && !isOpen) ? -1 : undefined}
      className={`transition-colors duration-300 ${
        mobile
          ? "py-3 text-left text-xl"
          : "whitespace-nowrap text-base lg:text-[15px] xl:text-lg"
      } ${
        isActive(link)
          ? "cursor-default text-fourth"
          : "text-fourth hover:text-fourth/30"
      }`}
    >
      {link.label}
    </button>
    );
  };

  const half = Math.ceil(links.length / 2);

  // Header/nav sizing: adjust h-16 and md:h-20 for bar height, max-w-7xl
  // for content width, and px-4/md:px-8 for horizontal side padding. The
  // header classes control its fixed position/layer; bg-primary/drop-shadow-md
  // below adjust the bar background and shadow.
  return (
    <header className={`fixed inset-x-0 top-0 z-[9999] font-rocaTwoRegular font-black transition-transform duration-700 ease-out motion-reduce:transition-none ${homeIntroStage >= 1 ? "translate-y-0" : "-translate-y-[calc(100%+3rem)]"}`}>
      <div className="bg-white drop-shadow-md">
        <nav className="relative mx-auto grid h-16 w-full max-w-7xl grid-cols-2 items-center gap-4 px-4 md:h-20 md:px-8 lg:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)]">
          {!hasCookieConsentChoice && (
            <button
              type="button"
              onClick={openCookieConsent}
              aria-label="Настройки за бисквитки"
              className={`${cookieButtonClassName} absolute left-4 top-1/2 z-20 -translate-y-1/2 lg:hidden`}
            >
              <FaCookieBite
                aria-hidden="true"
                className="h-4 w-4 shrink-0 max-[359px]:h-3 max-[359px]:w-3"
              />
              Бисквитки
            </button>
          )}
          {/* Desktop links are grouped beside the logo, with wider spacing at xl. */}
          <div
            className={`col-start-1 hidden items-center justify-end gap-3 transition-opacity duration-1000 motion-reduce:transition-none lg:flex xl:gap-6 ${
              homeIntroStage >= 3
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            {!hasCookieConsentChoice && (
              <button
                type="button"
                onClick={openCookieConsent}
                aria-label="Настройки за бисквитки"
                tabIndex={homeIntroStage < 3 ? -1 : undefined}
                className="whitespace-nowrap text-base uppercase text-fourth transition-colors duration-300 hover:text-fourth/30 lg:text-[15px] xl:text-lg"
              >
                Бисквитки
              </button>
            )}
            {links.slice(0, half).map((l) => renderLink(l, false))}
          </div>
          {/* Mobile title position is adjusted with left-4; its text size,
              font, and color are set on the button below. */}
          {/* <div className="absolute left-4 top-1/2 flex -translate-y-1/2 items-center md:hidden">
            <button
              type="button"
              onClick={() => go("/")}
              aria-label="Прегърната — Начало"
              className="whitespace-nowrap font-magnoliaScript text-xl text-fourth transition-opacity hover:opacity-70"
            >
              Прегърната
            </button>
          </div> */}

          {/* Center logo holder: w-24/md:w-32 sets its width; change the
              matching logo SVG height below to resize the artwork. Its top-0
              and h-full align the holder to the navigation bar. */}
          <div className="pointer-events-none absolute left-1/2 top-0 z-10 h-full w-24 -translate-x-1/2 md:w-32">
            {/* White tab width/height and left offset are set with w-[170%],
                h-9/md:h-12, and -left-[35%]. The path controls its curve. */}
            <svg
              aria-hidden="true"
              viewBox="0 0 200 60"
              preserveAspectRatio="none"
              className="pointer-events-none absolute -left-[35%] top-full -mt-px h-9 w-[170%] fill-white md:h-12"
            >
              <path d="M0 0 C 55 0, 55 60, 100 60 C 145 60, 145 0, 200 0 Z" />
            </svg>
          </div>
          <div
            className={`absolute left-1/2 top-0 z-10 h-full w-24 -translate-x-1/2 transition-opacity duration-1000 motion-reduce:transition-none md:w-32 ${
              homeIntroStage >= 2
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            {/* Adjust top-4 to raise/lower the logo within its tab. */}
            <button
              type="button"
              onClick={() => {
                if (location.pathname === "/") {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                  setIsOpen(false);
                  return;
                }
                go("/");
              }}
              aria-label="Начало"
              tabIndex={homeIntroStage < 2 ? -1 : undefined}
              className="absolute left-1/2 top-2 flex -translate-x-1/2 items-center justify-center transition-opacity hover:opacity-70"
            >
              {/* Keep the viewBox matched to the source artwork; the height
                  classes set logo size at mobile and desktop breakpoints. */}
              <svg
                aria-hidden="true"
                viewBox="-370 -80 2253 2910"
                className="h-[4.5rem] w-auto overflow-visible md:h-24"
              >
                <defs>
                  {/* Change this path to adjust the route and length traveled
                      by the animated lettering. */}
                  <path
                    ref={logoTrackRef}
                    id="menu-logo-track"
                    d="M-990 1328.2C-860 1478 -630 1588 -600 1778.5A1393.7 1451.5 0 0 0 2150.9 1778.5L2150.9 656.6A1393.7 1451.5 0 0 0 1742.3 -370.6"
                  />
                </defs>
                {/* Image dimensions/coordinates align the imported logo to the
                    SVG artwork; adjust together only if the source artwork changes. */}
                <image
                  href={logoSmall}
                  x="0"
                  y="0"
                  width="1513"
                  height="2436"
                />
                {/* Adjust fill/fontFamily/fontSize to change lettering color,
                    typeface, and scale without changing the animation path. */}
                <text
                  className="text-secondary"
                  fill="currentColor"
                  fontFamily="Magnolia Script, cursive"
                  fontSize="700"
                  letterSpacing="100"
                >
                  {/* This text follows the path above; the end offset constant
                      controls its final position on that path. */}
                  <textPath
                    ref={logoTextPathRef}
                    href="#menu-logo-track"
                    startOffset="-9999"
                  >
                    Прегърната
                  </textPath>
                </text>
              </svg>
            </button>
          </div>

          <div
            className={`col-start-3 hidden items-center justify-start gap-3 transition-opacity duration-1000 motion-reduce:transition-none lg:flex xl:gap-6 ${
              homeIntroStage >= 3
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            {links.slice(half).map((l) => renderLink(l, false))}
            {hasCookieConsentChoice && (
              <button
                type="button"
                onClick={openCookieConsent}
                aria-label="Настройки за бисквитки"
                tabIndex={homeIntroStage < 3 ? -1 : undefined}
                className="whitespace-nowrap text-base uppercase text-fourth transition-colors duration-300 hover:text-fourth/30 lg:text-[15px] xl:text-lg"
              >
                Бисквитки
              </button>
            )}
          </div>
          <div
            className={`col-start-2 flex justify-end transition-opacity duration-1000 motion-reduce:transition-none lg:hidden ${
              homeIntroStage >= 3
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            {/* Button h-12/w-12 sets the tap target; icon h-6/w-6 sets its size.
                Adjust strokeWidth below for thicker/thinner lines. */}
            <button
              type="button"
              onClick={() => setIsOpen((v) => !v)}
              aria-label="Меню"
              aria-expanded={isOpen}
              tabIndex={homeIntroStage < 3 ? -1 : undefined}
              className="flex h-12 w-12 items-center justify-center rounded-full hover:text-fourth/30"
            >
              <svg
                className="h-6 w-6 text-fourth"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d={
                    isOpen ? "M6 6l12 12M6 18L18 6" : "M4 6h16M4 12h16M4 18h16"
                  }
                />
              </svg>
            </button>
          </div>
        </nav>

        <div
          className={`overflow-hidden transition-all duration-300 ease-in-out lg:hidden ${
            isOpen
              ? "max-h-[calc(100vh-4rem)] opacity-100"
              : "max-h-0 opacity-0"
          }`}
        >
          {/* The viewport-based max height keeps the full menu usable on small screens. */}
          {/* Adjust px-6 for menu side padding, pb-3/pt-6 for vertical padding,
              and py-3/text-xl in renderLink for row spacing and text size. */}
          <div className="flex max-h-[calc(100vh-4rem)] flex-col divide-y divide-gray-200 overflow-y-auto px-6 pb-3 pt-6">
            {links.map((l) => renderLink(l, true))}
            <button
              type="button"
              onClick={openCookieConsent}
              aria-label="Настройки за бисквитки"
              tabIndex={homeIntroStage < 3 || !isOpen ? -1 : undefined}
              className={
                hasCookieConsentChoice
                  ? "py-3 text-left text-xl uppercase text-fourth transition-colors duration-300 hover:text-fourth/30"
                  : `${cookieButtonClassName} my-3 self-start`
              }
            >
              {!hasCookieConsentChoice && (
                <FaCookieBite
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0"
                />
              )}
              Бисквитки
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default PopupMenu;
