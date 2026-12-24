import {
  BookOpen, Bot, Brain, Briefcase, Bug, Calculator, ChartLine, Cloud, Code2, Compass, Cpu, Database, FileText, FlaskConical, Globe2,
  GraduationCap, Hammer, Heart, Languages, Lightbulb, Mail, Palette, PenLine, Rocket, Search, Shield, SlidersHorizontal, Sparkles, Star,
  Terminal, type LucideIcon,
} from 'lucide-react'

/** The icons an agent can have, by the name its file keeps. */
export const agentIcons: Record<string, LucideIcon> = {
  bot: Bot, sliders: SlidersHorizontal, code: Code2, terminal: Terminal, bug: Bug, hammer: Hammer, cpu: Cpu, database: Database, cloud: Cloud,
  shield: Shield, search: Search, globe: Globe2, compass: Compass, book: BookOpen, study: GraduationCap, brain: Brain, idea: Lightbulb,
  science: FlaskConical, calculator: Calculator, chart: ChartLine, briefcase: Briefcase, document: FileText, write: PenLine, mail: Mail,
  languages: Languages, palette: Palette, sparkles: Sparkles, star: Star, heart: Heart, rocket: Rocket,
}

/** The name of the icon an agent shows when its file does not choose a known one. */
export function agentIconName(agent?: { name: string; icon?: string } | null): string {
  if (agent?.icon && Object.hasOwn(agentIcons, agent.icon)) return agent.icon
  return agent?.name.toLowerCase() === 'configurer' ? 'sliders' : 'bot'
}
