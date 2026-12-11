import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const URL = "https://onda-design-studio-website-template-v1.21st.app/";
const OUT = "C:/Users/rayan/AppData/Local/Temp/opencode/onda";
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();

// Mobile: hero + menu aberto
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(URL, { waitUntil: "load" });
await mobile.waitForTimeout(1800);
await mobile.screenshot({ path: `${OUT}/mobile-hero.png` });
await mobile.locator(".nav__menu").click();
await mobile.waitForTimeout(900);
await mobile.screenshot({ path: `${OUT}/mobile-menu.png` });
const menu = await mobile.evaluate(() => {
  const el = document.querySelector(".menu");
  const links = [...document.querySelectorAll(".menu a")].map((a) => ({
    text: a.innerText.trim(),
    href: a.getAttribute("href"),
    delay: getComputedStyle(a).animationDelay || getComputedStyle(a).transitionDelay,
  }));
  return {
    expanded: document.querySelector(".nav__menu")?.getAttribute("aria-expanded"),
    menuClass: el?.className,
    menuVisibility: el ? getComputedStyle(el).visibility : null,
    links: links.slice(0, 12),
  };
});

// Desktop: hover no CTA, link e card de trabalho
const desktop = await browser.newPage({ viewport: { width: 1365, height: 932 } });
await desktop.goto(URL, { waitUntil: "load" });
await desktop.waitForTimeout(1200);
await desktop.hover(".nav__cta");
await desktop.waitForTimeout(450);
await desktop.screenshot({ path: `${OUT}/hover-cta.png`, clip: { x: 1040, y: 0, width: 320, height: 90 } });
await desktop.hover('.nav__links a[href="#work"]');
await desktop.waitForTimeout(450);
await desktop.screenshot({ path: `${OUT}/hover-link.png`, clip: { x: 400, y: 0, width: 500, height: 90 } });

// Prefers-reduced-motion: o site não ativa o kit
const reduced = await browser.newPage({ viewport: { width: 1365, height: 932 }, reducedMotion: "reduce" });
await reduced.goto(URL, { waitUntil: "load" });
await reduced.waitForTimeout(900);
const reducedState = await reduced.evaluate(() => ({
  live: document.documentElement.hasAttribute("data-8b-live"),
  apertureAnimation: getComputedStyle(document.querySelector(".hero__aperture")).animationName,
  imgAnimation: getComputedStyle(document.querySelector(".hero__img")).animationName,
}));

// Contagem de cards e medidas do palco
const metrics = await desktop.evaluate(() => {
  const work = document.querySelector("#work");
  const track = work.querySelector(".work__track");
  const cases = [...track.querySelectorAll(".case")].map((c) => ({
    w: Math.round(c.getBoundingClientRect().width),
    title: c.querySelector("h3, .case__title")?.innerText,
  }));
  const again = document.querySelectorAll("#again .partner").length;
  const services = document.querySelectorAll("#capabilities .service").length;
  return { cases, again, services, workHeight: work.getBoundingClientRect().height };
});

await browser.close();
console.log(JSON.stringify({ menu, reducedState, metrics }, null, 2));
