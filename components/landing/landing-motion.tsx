"use client";

import { useEffect } from "react";

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".lv");
    if (!root) return;

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    if (!window.location.hash) window.scrollTo(0, 0);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reveals = Array.from(root.querySelectorAll<HTMLElement>(".lv-reveal, .lv-split"));
    const storyRows = Array.from(root.querySelectorAll<HTMLElement>(".lv-story"));
    const frame = root.querySelector<HTMLElement>(".lv-stories__frame");

    const revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) entry.target.classList.add("is-in");
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -8% 0px" },
    );
    reveals.forEach((element) => revealObserver.observe(element));

    let activeStory = 0;
    let storyCandidate = 0;
    let storyTimer = 0;

    function applyStory(index: number) {
      activeStory = index;
      if (frame) frame.dataset.active = String(index);
      storyRows.forEach((row, rowIndex) => row.classList.toggle("is-active", rowIndex === index));
    }

    if (reduce) {
      reveals.forEach((element) => element.classList.add("is-in"));
      applyStory(0);
      return () => {
        revealObserver.disconnect();
      };
    }

    const hero = root.querySelector<HTMLElement>(".lv-hero");
    const orb = root.querySelector<HTMLElement>(".lv-hero__period");
    const statementDot = root.querySelector<HTMLElement>(".lv-statement__dot");
    const work = root.querySelector<HTMLElement>(".lv-work");
    const workStage = root.querySelector<HTMLElement>(".lv-work__stage");
    const workWindow = root.querySelector<HTMLElement>(".lv-work__window");
    const workTrack = root.querySelector<HTMLElement>(".lv-work__track");
    const modules = root.querySelector<HTMLElement>(".lv-modules");
    const modCards = Array.from(root.querySelectorAll<HTMLElement>(".lv-mod-card"));
    const services = Array.from(root.querySelectorAll<HTMLElement>(".lv-service"));
    const method = root.querySelector<HTMLElement>(".lv-method");
    const steps = Array.from(root.querySelectorAll<HTMLElement>(".lv-step"));
    const stations = Array.from(root.querySelectorAll<HTMLElement>(".lv-station"));
    const footer = root.querySelector<HTMLElement>(".lv-footer");

    let vh = window.innerHeight;
    let vw = window.innerWidth;
    let workTop = 0;
    let workHeight = 0;
    let workRun = 0;
    let modulesTop = 0;
    let modulesHeight = 0;
    let methodTop = 0;
    let methodHeight = 0;
    let footerTop = 0;
    let footerHeight = 0;

    function measure() {
      vh = window.innerHeight;
      vw = window.innerWidth;

      if (hero && orb && statementDot) {
        hero.style.setProperty("--hp", "0");
        const orbBox = orb.getBoundingClientRect();
        const dotBox = statementDot.getBoundingClientRect();
        const dx = dotBox.left + dotBox.width / 2 - (orbBox.left + orbBox.width / 2);
        const dy = dotBox.top + dotBox.height / 2 - (orbBox.top + orbBox.height / 2);
        hero.style.setProperty("--dx", `${dx.toFixed(2)}px`);
        hero.style.setProperty("--dy", `${dy.toFixed(2)}px`);
        hero.style.setProperty("--orb-s", `${Math.max(0.03, dotBox.width / Math.max(1, orbBox.width)).toFixed(4)}`);
      }

      if (work && workStage && workTrack && workWindow) {
        workTop = work.getBoundingClientRect().top + window.scrollY;
        workHeight = work.offsetHeight;
        const padding = parseFloat(getComputedStyle(workStage).paddingLeft) || 0;
        workRun = Math.max(0, workTrack.scrollWidth - workWindow.clientWidth + padding);
      }

      modulesTop = modules ? modules.getBoundingClientRect().top + window.scrollY : 0;
      modulesHeight = modules?.offsetHeight ?? 0;
      methodTop = method ? method.getBoundingClientRect().top + window.scrollY : 0;
      methodHeight = method?.offsetHeight ?? 0;
      footerTop = footer ? footer.getBoundingClientRect().top + window.scrollY : 0;
      footerHeight = footer?.offsetHeight ?? 0;
    }

    let raf = 0;
    let queued = false;

    function update() {
      queued = false;
      const y = window.scrollY;
      if (hero) {
        const range = Math.max(1, vh * 0.88);
        hero.style.setProperty("--hp", clamp(y / range).toFixed(4));
      }

      if (work && workTrack) {
        const progress = clamp((y - workTop) / Math.max(1, workHeight - vh));
        work.style.setProperty("--wp", progress.toFixed(4));
        if (vw <= 900 && workWindow) {
          const workCards = Array.from(workTrack.children).filter(
            (element): element is HTMLElement => element instanceof HTMLElement && element.classList.contains("lv-case"),
          );
          if (workCards.length) {
            const position = progress * (workCards.length - 1);
            const low = Math.min(workCards.length - 1, Math.floor(position));
            const high = Math.min(workCards.length - 1, low + 1);
            const mix = position - low;
            const centreOf = (card: HTMLElement) =>
              card.offsetLeft + card.offsetWidth / 2 - workWindow.clientWidth / 2;
            const lowCard = workCards[low];
            const highCard = workCards[high];
            if (lowCard && highCard) {
              const from = centreOf(lowCard);
              const to = centreOf(highCard);
              const target = from + (to - from) * mix;
              const clamped = Math.max(0, Math.min(target, workRun));
              workTrack.style.transform = `translate3d(${(-clamped).toFixed(2)}px, 0, 0)`;
            }
          }
        } else {
          workTrack.style.transform = `translate3d(${(-workRun * progress).toFixed(2)}px, 0, 0)`;
        }
      }

      if (modules) {
        const progress = clamp((y - modulesTop) / Math.max(1, modulesHeight - vh));
        const active = progress * (modCards.length - 1);
        modCards.forEach((card, index) => {
          const offset = index - active;
          const distance = Math.abs(offset);
          card.style.setProperty("--mx", `${(offset * 18).toFixed(2)}%`);
          card.style.setProperty("--my", `${(distance * 30).toFixed(2)}px`);
          card.style.setProperty("--mr", `${(offset * -5.5).toFixed(2)}deg`);
          card.style.setProperty("--ms", `${(1 - distance * 0.06).toFixed(3)}`);
          card.style.setProperty("--mo", `${clamp(1 - distance * 0.17, 0.05, 1).toFixed(3)}`);
          card.style.zIndex = String(30 - Math.round(distance * 4));
        });
      }

      if (services.length) {
        services.forEach((card, index) => {
          const next = services[index + 1];
          const nextTop = next ? next.getBoundingClientRect().top : vh;
          const cover = clamp(1 - (nextTop - (90 + index * 14)) / (vh * 0.58));
          card.style.setProperty("--sc", `${(1 - cover * 0.05).toFixed(3)}`);
          card.style.setProperty("--shade", `${(cover * 0.45).toFixed(3)}`);
        });
      }

      if (method) {
        const progress = clamp((y - methodTop) / Math.max(1, methodHeight - vh));
        method.style.setProperty("--mp", progress.toFixed(4));
        const activeIndex = Math.min(steps.length - 1, Math.floor(progress * steps.length + 0.0001));
        steps.forEach((step, index) => {
          step.dataset.state = index === activeIndex ? "active" : index === activeIndex + 1 ? "next" : "idle";
        });
        stations.forEach((station, index) => {
          station.dataset.active = String(index === activeIndex);
        });
      }

      if (storyRows.length) {
        const focus = vh * 0.42;
        let best = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        storyRows.forEach((row, index) => {
          const rect = row.getBoundingClientRect();
          const distance = Math.abs(rect.top + rect.height / 2 - focus);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
          }
        });
        if (best !== storyCandidate) {
          storyCandidate = best;
          window.clearTimeout(storyTimer);
          storyTimer = window.setTimeout(() => {
            if (storyCandidate !== activeStory) applyStory(storyCandidate);
          }, 180);
        }
      }

      if (footer) {
        const progress = clamp((y + vh - footerTop) / Math.max(1, footerHeight + vh * 0.3));
        const eased = 1 - Math.pow(1 - progress, 2.1);
        footer.style.setProperty("--fp", eased.toFixed(4));
      }
    }

    function onScroll() {
      if (queued) return;
      queued = true;
      raf = requestAnimationFrame(update);
    }

    function onResize() {
      measure();
      update();
    }

    measure();
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("load", onResize);
    const timer = window.setTimeout(onResize, 700);

    return () => {
      revealObserver.disconnect();
      window.clearTimeout(storyTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("load", onResize);
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, []);

  return null;
}
