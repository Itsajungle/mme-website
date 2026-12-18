"use client";

// Prospect records for the sales screens. Demo leads and saved prospects are merged:
// a saved record with the same id carries the rep's edits on top of the demo lead.

import { useCallback, useEffect, useMemo, useState } from "react";
import { MOCK_CLIENTS, type PipelineStageId, type Temperature } from "@/lib/sales-portal/demo-data";

export interface Prospect {
  id: string;
  name: string;
  sector: string;
  pipelineStage: PipelineStageId;
  temperature: Temperature;
  assignedRep: string;
  annualValue: number;
  nextAction: string;
  daysInStage: number;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  location: string;
  offer: string;
  notes: string;
  isClient: boolean;
  socialAddon: boolean;
  brandPrimary: string;
  brandAccent: string;
  brandLook: string;
  brandTone: string;
  brandSuggested: boolean;
  saved: boolean; // has a saved record behind it
}

export interface SpecAd {
  id: string;
  prospectId: string;
  repId: string | null;
  advertiserName: string;
  keyMessage: string | null;
  script: string | null;
  audioUrl: string;
  duration: number | null;
  tone: string | null;
  score: number | null;
  createdAt: string;
}

interface Row {
  id: string; name: string; sector: string | null; pipeline_stage: string; temperature: string;
  assigned_rep: string | null; annual_value: number | string | null; contact_name: string | null; contact_role: string | null;
  contact_email: string | null; contact_phone: string | null; website: string | null; location: string | null;
  offer: string | null; notes: string | null; next_action: string | null; created_at: string; updated_at?: string;
  is_client?: boolean | null; social_addon?: boolean | null;
  brand?: { primary?: string; accent?: string; look?: string; tone?: string; suggested?: boolean } | null;
}

interface AdRow {
  id: string; prospect_id: string; rep_id: string | null; advertiser_name: string; key_message: string | null;
  script: string | null; audio_url: string; duration: number | null; tone: string | null; score: number | null; created_at: string;
}

export const blankProspect = (repId: string): Prospect => ({
  id: "", name: "", sector: "", pipelineStage: "first-contact", temperature: "cool", assignedRep: repId, annualValue: 0,
  nextAction: "", daysInStage: 0, contactName: "", contactRole: "", contactEmail: "", contactPhone: "", website: "",
  location: "", offer: "", notes: "", isClient: false, socialAddon: false, brandPrimary: "", brandAccent: "", brandLook: "", brandTone: "", brandSuggested: false, saved: false,
});

function fromRow(r: Row, base?: Prospect): Prospect {
  const days = Math.max(0, Math.floor((Date.now() - new Date(r.created_at).getTime()) / 86400000));
  return {
    id: r.id,
    name: r.name,
    sector: r.sector || base?.sector || "",
    pipelineStage: (r.pipeline_stage as PipelineStageId) || base?.pipelineStage || "first-contact",
    temperature: (r.temperature as Temperature) || base?.temperature || "cool",
    assignedRep: r.assigned_rep || base?.assignedRep || "",
    annualValue: Number(r.annual_value) || base?.annualValue || 0,
    nextAction: r.next_action || base?.nextAction || "",
    daysInStage: base && r.pipeline_stage === base.pipelineStage ? base.daysInStage : base ? Math.max(0, Math.floor((Date.now() - new Date(r.updated_at || r.created_at).getTime()) / 86400000)) : days,
    contactName: r.contact_name || "",
    contactRole: r.contact_role || "",
    contactEmail: r.contact_email || "",
    contactPhone: r.contact_phone || "",
    website: r.website || "",
    location: r.location || "",
    offer: r.offer || "",
    notes: r.notes || "",
    isClient: r.is_client === true,
    socialAddon: r.social_addon === true,
    brandPrimary: r.brand?.primary || "",
    brandAccent: r.brand?.accent || "",
    brandLook: r.brand?.look || "",
    brandTone: r.brand?.tone || "",
    brandSuggested: r.brand?.suggested === true,
    saved: true,
  };
}

export function useProspects(stationId: string) {
  const [rows, setRows] = useState<Row[]>([]);
  const [adRows, setAdRows] = useState<AdRow[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/sales-portal/prospects?station=${encodeURIComponent(stationId)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load prospects");
      setRows(data.prospects || []);
      setAdRows(data.ads || []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load prospects");
    }
  }, [stationId]);

  useEffect(() => { void load(); }, [load]);

  const prospects = useMemo<Prospect[]>(() => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const demo: Prospect[] = MOCK_CLIENTS.map((c) => {
      const base: Prospect = {
        ...blankProspect(c.assignedRep), id: c.id, name: c.name, sector: c.sector, pipelineStage: c.pipelineStage,
        temperature: c.temperature, annualValue: c.annualValue, nextAction: c.nextAction, daysInStage: c.daysInStage,
      };
      const row = byId.get(c.id);
      return row ? fromRow(row, base) : base;
    });
    const demoIds = new Set(MOCK_CLIENTS.map((c) => c.id));
    const added = rows.filter((r) => !demoIds.has(r.id)).map((r) => fromRow(r));
    return [...added, ...demo];
  }, [rows]);

  const ads = useMemo<SpecAd[]>(
    () => adRows.map((a) => ({
      id: a.id, prospectId: a.prospect_id, repId: a.rep_id, advertiserName: a.advertiser_name, keyMessage: a.key_message,
      script: a.script, audioUrl: a.audio_url, duration: a.duration, tone: a.tone, score: a.score, createdAt: a.created_at,
    })),
    [adRows]
  );

  const saveProspect = useCallback(async (p: Prospect): Promise<Prospect> => {
    const res = await fetch("/api/sales-portal/prospects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ station: stationId, prospect: p }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.prospect) throw new Error(data.error || "Could not save the prospect");
    await load();
    return fromRow(data.prospect as Row, p.id ? p : undefined);
  }, [stationId, load]);

  const saveSpecAd = useCallback(async (ad: {
    prospectId: string; repId: string; advertiserName: string; keyMessage?: string; script?: string;
    audioUrl: string; duration?: number; tone?: string; score?: number;
  }) => {
    const res = await fetch("/api/sales-portal/spec-ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ station: stationId, ...ad }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not save the spec ad");
    await load();
  }, [stationId, load]);

  return { prospects, ads, error, saveProspect, saveSpecAd, reload: load };
}
