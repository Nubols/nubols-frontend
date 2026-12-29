import {
  BookOpen, Bot, Brain, Briefcase, Bug, Calculator, ChartLine, Cloud, Code2, Compass, Cpu, Database, FileText, FlaskConical, Globe2,
  GraduationCap, Hammer, Heart, Laptop, Languages, Lightbulb, Mail, Monitor, Palette, PenLine, Rocket, Search, Server, Shield, SlidersHorizontal, Sparkles, Star,
  Terminal, type LucideIcon,
} from 'lucide-react'

/** The icons an agent can have, by the name its file keeps. */
export const agentIcons: Record<string, LucideIcon> = {
  bot: Bot, sliders: SlidersHorizontal, code: Code2, terminal: Terminal, bug: Bug, hammer: Hammer, cpu: Cpu, database: Database, cloud: Cloud,
  shield: Shield, search: Search, globe: Globe2, compass: Compass, book: BookOpen, study: GraduationCap, brain: Brain, idea: Lightbulb,
  science: FlaskConical, calculator: Calculator, chart: ChartLine, briefcase: Briefcase, document: FileText, write: PenLine, mail: Mail,
  languages: Languages, palette: Palette, sparkles: Sparkles, star: Star, heart: Heart, rocket: Rocket,
}

/** The icons a machine can have: its own kinds, then the agents'. */
export const machineIcons: Record<string, LucideIcon> = { laptop: Laptop, monitor: Monitor, server: Server, ...agentIcons }

/** The name of the icon an agent shows when its file does not choose a known one. */
export function agentIconName(agent?: { name: string; icon?: string } | null): string {
  if (agent?.icon && Object.hasOwn(agentIcons, agent.icon)) return agent.icon
  return agent?.name.toLowerCase() === 'configurer' ? 'sliders' : 'bot'
}

/** The colors its icon can have, by the name its file keeps: the charts' colors, which suit both themes. */
export const agentColors: Record<string, string> = {
  blue: 'var(--color-data-series-1)', teal: 'var(--color-data-series-6)', green: 'var(--color-data-series-3)', yellow: 'var(--color-data-series-5)',
  orange: 'var(--color-data-series-2)', pink: 'var(--color-data-series-7)', purple: 'var(--color-data-series-4)',
}

/** Its icon's color as CSS; undefined keeps the color of the text around it. */
export function agentColor(agent?: { color?: string } | null): string | undefined {
  return agent?.color && Object.hasOwn(agentColors, agent.color) ? agentColors[agent.color] : undefined
}
