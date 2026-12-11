"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ClipboardCheck, FileText, Loader2, Search, Users } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/field";

interface ResultGroup {
  customers: Array<{ id: string; label: string; sublabel: string; href: string }>;
  quotes: Array<{ id: string; label: string; sublabel: string; href: string }>;
  orders: Array<{ id: string; label: string; sublabel: string; href: string }>;
}

const empty: ResultGroup = { customers: [], quotes: [], orders: [] };

const groups = [
  { key: "customers" as const, label: "Clientes", icon: Users },
  { key: "orders" as const, label: "Ordens de serviço", icon: ClipboardCheck },
  { key: "quotes" as const, label: "Orçamentos", icon: FileText },
];

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ResultGroup>(empty);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") || (event.key === "/" && !typing)) {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (query.trim().length < 2) {
      setResults(empty);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const handle = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (response.ok) setResults((await response.json()) as ResultGroup);
      } catch {
        /* busca cancelada */
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(handle);
    };
  }, [query, open]);

  const total = results.customers.length + results.orders.length + results.quotes.length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-11 w-full max-w-[520px] items-center gap-2.5 rounded-field border border-border bg-surface px-3.5 text-left text-body text-fg-muted transition-fast hover:border-border-strong hover:text-fg"
        aria-label="Buscar cliente, orçamento ou OS"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">Buscar cliente, orçamento ou OS…</span>
        <kbd className="hidden rounded-xs border border-border px-1.5 py-0.5 text-caption text-fg-muted sm:inline">
          /
        </kbd>
      </button>

      <Modal
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setQuery("");
            setResults(empty);
          }
        }}
        title="Busca global"
        description="Encontre clientes, ordens de serviço e orçamentos."
        size="lg"
      >
        <div className="flex flex-col gap-4">
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nome, telefone, número da OS…"
            startIcon={<Search className="size-4" aria-hidden="true" />}
            aria-label="Termo de busca"
            endAdornment={loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          />

          {query.trim().length < 2 ? (
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { href: "/clientes", label: "Clientes", icon: Users },
                { href: "/ordens", label: "Ordens", icon: ClipboardCheck },
                { href: "/orcamentos", label: "Orçamentos", icon: FileText },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center gap-2 rounded-field border border-border px-3 text-body text-fg-soft transition-fast hover:border-border-strong hover:text-fg"
                >
                  <item.icon className="size-4" aria-hidden="true" />
                  {item.label}
                  <ArrowRight className="ml-auto size-3.5" aria-hidden="true" />
                </Link>
              ))}
            </div>
          ) : total === 0 && !loading ? (
            <p className="py-6 text-center text-body text-fg-soft">
              Nenhum resultado para <strong className="text-fg">{query}</strong>.
            </p>
          ) : (
            <div className="flex max-h-[50vh] flex-col gap-4 overflow-y-auto">
              {groups.map((group) => {
                const items = results[group.key];
                if (items.length === 0) return null;
                return (
                  <div key={group.key}>
                    <p className="mb-1.5 text-caption font-semibold tracking-[0.08em] text-fg-muted uppercase">
                      {group.label}
                    </p>
                    <ul className="flex flex-col gap-0.5">
                      {items.map((item) => (
                        <li key={item.id}>
                          <Link
                            href={item.href}
                            onClick={() => setOpen(false)}
                            className="flex min-h-11 items-center gap-3 rounded-field px-2.5 transition-fast hover:bg-surface-hover"
                          >
                            <group.icon className="size-4 shrink-0 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-body font-semibold text-fg">{item.label}</span>
                              <span className="block truncate text-caption text-fg-muted">{item.sublabel}</span>
                            </span>
                            <ArrowRight className="size-3.5 text-fg-muted" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
