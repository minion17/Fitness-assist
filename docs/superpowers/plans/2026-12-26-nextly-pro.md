# NEXTLY PRO Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a theme-aware PRO screen accessible from Settings with real status and transparent planned features.
**Architecture:** Profile owns route state; NextlyPro component queries existing authenticated entitlement only, renders a dedicated screen with retry, errors, terms selector and no checkout.
**Tech Stack:** React, TypeScript, CSS, Vitest.
**Spec:** docs/superpowers/specs/2026-12-26-nextly-pro-design.md

## Global Constraints
No fake checkout, payment dates, prices or entitlement changes. No client-side entitlement grants. Use existing theme tokens and static mascot asset.

## Review Focus
Guest vs active, active with date vs team access without date, failed/malformed requests, account switch during fetch, annual selection without fake purchase.

### Task 1: Settings → PRO
- [ ] Add failing App integration test covering navigation and disabled checkout.
- [ ] Implement NextlyPro.tsx and NextlyPro.css, wire App.tsx.
- [ ] Verify server status, failures, guest and both expiry states in unit tests.
- [ ] Run frontend suite and build; inspect preview; commit reviewed changes.
