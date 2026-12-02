// Family office rules: advisor effects and upkeep, the Personal Assistants'
// promotions and honours, lobbying campaigns and role bonuses.
import { ADVISORS, ADVISORS_BY_ID, type AdvisorDef, type AdvisorRole, type Campaign } from '../data/advisors'
import { pickEventRarity, type EventRarity } from '../data/events'
import type { Sector } from '../data/items'
import type { ModifierSource } from './modifiers'
import { simOffer, simOfferIncluded } from '../utils/simOffer'

export interface AdvisorInstance {
  uid: string
  advisorId: string
  // Generations served in a PA chair. A PA is promoted one tier every
  // SERVICE_GENERATIONS_PER_TIER: up their advisor family's rarities, then
  // through the honours
  servedGenerations: number
  // Active time in office, which drives lobbying campaigns
  campaignMs: number
}

export const BASE_OFFICE_SEATS = 3
export const SERVICE_GENERATIONS_PER_TIER = 1
// Tiers: 0 common, 1 rare, 2 legendary, then honours earned only by service
export const HONOURS: ReadonlyArray<string> = ['MBE', 'OBE', 'Knighthood', 'Peerage']
export const MAX_TIER = 2 + HONOURS.length
// Each tier past what the family offers adds this much of its best advisor's
// effect (and pay): a peer is three times a legendary
export const HONOUR_STEP = 0.5
// A PA's child arrives one tier below them, never above Legendary: honours aren't inherited
export const CHILD_MAX_TIER = 2

const RARITY_TIER: Readonly<Record<EventRarity, number>> = { common: 0, rare: 1, legendary: 2 }

// The advisor in a family at a tier, or its best below that
function familyAdvisorAt(family: string, tier: number): AdvisorDef | undefined {
  let best: AdvisorDef | undefined
  for (const a of ADVISORS) {
    if (a.family !== family || RARITY_TIER[a.rarity] > tier) continue
    if (!best || RARITY_TIER[a.rarity] > RARITY_TIER[best.rarity]) best = a
  }
  return best
}

// A buyer is worth offering only if they'd beat the one you have for that list
export function buyerTierOf(kind: 'jobs' | 'businesses', seats: ReadonlyArray<AdvisorInstance | null>, chairs: ReadonlyArray<AdvisorInstance | null>): number {
  let best = -1
  for (const s of seats) if (s && ADVISORS_BY_ID[s.advisorId]?.buyer === kind) best = Math.max(best, paTier(s))
  for (const p of chairs) if (p && ADVISORS_BY_ID[p.advisorId]?.buyer === kind) best = Math.max(best, paTier(p))
  return best
}

// The sector a specialist works in (a sector multiplier or campaign), or null
export function advisorSector(a: AdvisorDef): Sector | null {
  if (a.campaign) return a.campaign.sector
  const sectors = Object.keys(a.mods.sectorBusinessMult ?? {}) as Sector[]
  return sectors[0] ?? null
}

export function rarityTier(a: AdvisorDef): number {
  return RARITY_TIER[a.rarity]
}

export function paTier(inst: AdvisorInstance): number {
  const hired = ADVISORS_BY_ID[inst.advisorId]
  if (!hired) return 0
  return Math.min(MAX_TIER, RARITY_TIER[hired.rarity] + Math.floor(inst.servedGenerations / SERVICE_GENERATIONS_PER_TIER))
}

export interface PaStanding {
  tier: number
  // The advisor they now work as: promoted up the family where it goes
  def: AdvisorDef
  // The honour they hold, if any
  honour: string | null
  // Effect and pay, against def's own
  scale: number
  // Who they were hired as, when that differs
  hiredAs: AdvisorDef | null
  // Generations until the next promotion, or null at the top
  nextPromotionIn: number | null
}

export function paStanding(inst: AdvisorInstance): PaStanding | null {
  const hired = ADVISORS_BY_ID[inst.advisorId]
  if (!hired) return null
  const tier = paTier(inst)
  const def = familyAdvisorAt(hired.family, tier) ?? hired
  const scale = 1 + HONOUR_STEP * Math.max(0, tier - RARITY_TIER[def.rarity])
  const honour = tier > 2 ? HONOURS[tier - 3] : null
  const nextPromotionIn =
    tier >= MAX_TIER ? null : SERVICE_GENERATIONS_PER_TIER - (inst.servedGenerations % SERVICE_GENERATIONS_PER_TIER)
  return { tier, def, honour, scale, hiredAs: def.id === hired.id ? null : hired, nextPromotionIn }
}

// How a PA is named on screen: "Head Butler", "Head Butler, MBE"
export function paTitle(standing: PaStanding): string {
  if (!standing.honour) return standing.def.name
  if (standing.honour === 'Knighthood') return `${standing.def.name}, knighted`
  if (standing.honour === 'Peerage') return `${standing.def.name}, now in the Lords`
  return `${standing.def.name}, ${standing.honour}`
}

// At elevation a PA hands over to their child, who grew up around the job:
// one tier below the parent, never above Legendary, with no service yet
export function childOf(inst: AdvisorInstance, uid: string): AdvisorInstance | null {
  const hired = ADVISORS_BY_ID[inst.advisorId]
  if (!hired) return null
  const tier = Math.max(0, Math.min(paTier(inst) - 1, CHILD_MAX_TIER))
  const def = familyAdvisorAt(hired.family, tier) ?? hired
  return { uid, advisorId: def.id, servedGenerations: 0, campaignMs: 0 }
}

const PRODUCT_KEYS = [
  'clickMult',
  'businessMult',
  'purchaseCostMult',
  'legacyScale',
  'trustFundMult',
  'eventIntervalMult',
  'bossTimeMult',
  'scandalSeverity',
  'twistStrength',
  'windfallMult'
] as const

const SUM_KEYS = [
  'incomeDrain',
  'milestoneStepBonus',
  'trustFundShareAdd',
  'shadyBonus',
  'buyerItemTypes',
  'internsAdd',
  'offlineEfficiencyAdd'
] as const

function scaleSector(map: Partial<Record<Sector, number>> | undefined, factor: number): Partial<Record<Sector, number>> | undefined {
  if (!map) return undefined
  const out: Partial<Record<Sector, number>> = {}
  for (const [sector, mult] of Object.entries(map) as Array<[Sector, number]>) {
    out[sector] = mult ** factor
  }
  return out
}

// Scale a source's strength. Multipliers scale geometrically (m ** factor),
// so a "lower is better" multiplier shrinks towards zero but never reaches
// it; additive bonuses grow linearly.
export function scaleSource(src: ModifierSource, factor: number): ModifierSource {
  const out: ModifierSource = { ...src }
  for (const key of PRODUCT_KEYS) {
    if (src[key] !== undefined) out[key] = src[key]! ** factor
  }
  for (const key of SUM_KEYS) {
    if (src[key] !== undefined) out[key] = src[key]! * factor
  }
  out.sectorBusinessMult = scaleSector(src.sectorBusinessMult, factor)
  out.sectorCostMult = scaleSector(src.sectorCostMult, factor)
  return out
}

export function campaignSource(campaign: Campaign, campaignMs: number): ModifierSource {
  const minutes = campaignMs / 60_000
  const cut = Math.min(campaign.maxCostCut, campaign.costCutPerMin * minutes)
  const boost = Math.min(campaign.maxIncome, campaign.incomePerMin * minutes)
  return {
    sectorCostMult: { [campaign.sector]: 1 - cut },
    sectorBusinessMult: { [campaign.sector]: 1 + boost }
  }
}

// A PA works as their promoted advisor, scaled by any honours; pay follows
// Promotions and honours are earned in a PA chair, but kept wherever the
// advisor sits afterwards: they've earned them
function sourcesFor(def: AdvisorDef, inst: AdvisorInstance): { mods: ModifierSource; upkeep: ModifierSource; upkeepCut: number } {
  const standing = paStanding(inst)
  if (!standing) return { mods: def.mods, upkeep: def.upkeep, upkeepCut: def.upkeepCut ?? 0 }
  return {
    mods: scaleSource(standing.def.mods, standing.scale),
    upkeep: scaleSource(standing.def.upkeep, standing.scale),
    upkeepCut: (standing.def.upkeepCut ?? 0) * standing.scale
  }
}

// The most of the office's upkeep the finance team can waive between them
export const UPKEEP_CUT_CAP = 0.6

// Every modifier source the office contributes, PAs and open seats alike
// The extra office seats and PA chairs a set of staff bring, each scaled by
// a PA's standing like any effect, rounded down
export function officeRoom(staff: ReadonlyArray<AdvisorInstance>): { officeSeats: number; paChairs: number } {
  let officeSeats = 0
  let paChairs = 0
  for (const inst of staff) {
    const standing = paStanding(inst)
    const role = standing?.def ?? ADVISORS_BY_ID[inst.advisorId]
    if (!role?.room) continue
    const scale = standing?.scale ?? 1
    officeSeats += (role.room.officeSeats ?? 0) * scale
    paChairs += (role.room.paChairs ?? 0) * scale
  }
  return { officeSeats: Math.floor(officeSeats + 1e-9), paChairs: Math.floor(paChairs + 1e-9) }
}

// Who an advisor is now: a PA promoted up their family holds the role above
// (a PFI Consultant becomes the Privatisation Campaigner), and runs its
// campaign and its role bonus
// Kept by who they are and how long they've served, all a role depends on:
// the office asks for every advisor's role every second
const roles = new Map<string, AdvisorDef | undefined>()
export function advisorRole(inst: AdvisorInstance): AdvisorDef | undefined {
  const key = `${inst.advisorId}/${inst.servedGenerations}`
  if (roles.has(key)) return roles.get(key)
  const role = paStanding(inst)?.def ?? ADVISORS_BY_ID[inst.advisorId]
  roles.set(key, role)
  return role
}

export function officeModifierSources(advisors: ReadonlyArray<AdvisorInstance>): ModifierSource[] {
  return [...officeStaffSources(advisors), ...officeCampaignSources(advisors)]
}

// Everything the office brings but its campaigns: this depends only on who
// sits where and how long they've served, not on campaign time
export function officeStaffSources(advisors: ReadonlyArray<AdvisorInstance>): ModifierSource[] {
  const sources: ModifierSource[] = []
  const upkeeps: ModifierSource[] = []
  let upkeepCut = 0
  const bestRoleBonus = new Map<AdvisorRole, number>()
  for (const inst of advisors) {
    const def = ADVISORS_BY_ID[inst.advisorId]
    if (!def) continue
    const own = sourcesFor(def, inst)
    sources.push(own.mods)
    upkeeps.push(own.upkeep)
    upkeepCut += own.upkeepCut
    const role = advisorRole(inst) ?? def
    if (role.roleBonus) {
      const best = bestRoleBonus.get(role.roleBonus.role) ?? 0
      bestRoleBonus.set(role.roleBonus.role, Math.max(best, role.roleBonus.incomePerAdvisor))
    }
  }
  // A role bonus counts everyone in that role, but only the best one in the
  // office applies: two Group CFOs don't each count the other
  for (const [roleName, perAdvisor] of bestRoleBonus) {
    const count = advisors.filter((a) => advisorRole(a)?.roles.includes(roleName)).length
    const mult = 1 + perAdvisor * count
    sources.push({ businessMult: mult, clickMult: mult })
  }
  // The finance team's cuts add up rather than compound, to a cap
  const kept = 1 - Math.min(UPKEEP_CUT_CAP, upkeepCut)
  for (const upkeep of upkeeps) sources.push(kept === 1 ? upkeep : scaleSource(upkeep, kept))
  return sources
}

// Campaigners for the same cause pool their time: the cap is shared, so
// duplicates reach it sooner rather than doubling it.
export function officeCampaignSources(advisors: ReadonlyArray<AdvisorInstance>): ModifierSource[] {
  const campaignTime = new Map<string, { campaign: Campaign; ms: number }>()
  for (const inst of advisors) {
    const def = ADVISORS_BY_ID[inst.advisorId]
    if (!def) continue
    const role = advisorRole(inst) ?? def
    if (role.campaign) {
      const pooled = campaignTime.get(role.id) ?? { campaign: role.campaign, ms: 0 }
      pooled.ms += inst.campaignMs
      campaignTime.set(role.id, pooled)
    }
  }
  return [...campaignTime.values()].map(({ campaign, ms }) => campaignSource(campaign, ms))
}

// The allowance family only does anything while playing without tapping, so
// the headhunter only brings them then
// skip: advisors not worth offering, such as a buyer no better than yours
// internsOff: the family's Interns can't work (a Nepo Baby heir, the
// Hands-On scenario), so the staff who bring them aren't introduced
export function rollAdvisorOffer(rng: () => number, internsOff = false, skip: (a: AdvisorDef) => boolean = () => false): string[] {
  // The sim's strength report: only the advisor it is measuring
  const only = simOffer()
  if (only) return [only]
  const offer: string[] = []
  for (let guard = 0; offer.length < 3 && guard < 50; guard++) {
    const rarity = pickEventRarity(rng())
    const pool = ADVISORS.filter(
      (a) => a.rarity === rarity && !offer.includes(a.id) && !(internsOff && a.family === 'interns') && !skip(a)
    )
    if (pool.length === 0) continue
    offer.push(pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))].id)
  }
  // The sim's mixed-office runs: the advisor being measured is always among them
  const included = simOfferIncluded()
  if (included && !offer.includes(included)) offer[Math.max(0, offer.length - 1)] = included
  return offer
}
