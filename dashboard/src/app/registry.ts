/**
 * Every module of the dashboard, in navigation order. Adding a module: create `src/modules/<name>/` exporting a
 * `DashboardModule`, and add it here (ADR 0016). Its scopes are requested at sign-in automatically.
 */
import { contentModule } from '@/modules/content';
import { askModule } from '@/modules/ask';
import type { DashboardModule } from '@/shell';

export const modules: DashboardModule[] = [contentModule, askModule];
