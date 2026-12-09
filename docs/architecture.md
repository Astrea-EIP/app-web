---
title: Architecture
sidebar_position: 3
---

# Architecture

## Purpose

This page documents repository-local frontend architecture.

## Rules

- UI logic stays in this repository.
- Backend and engine business logic do not belong here.
- Shared organization standards are documented in the central handbook.

## Navigation and session

- `src/app/layout/` is the application shell (Figma « Navigation Web », page 30 - Web): skip link,
  header with the brand, the main navigation and the account (or « Se connecter »), and a bottom
  bar below 768 px. After each route change the focus moves to the page `h1`.
- The map is part of the Itinéraire screen, so it is not a navigation entry. It is the shared
  `RouteMap` component (`src/app/map/`, MapLibre GL JS loaded on demand, decision 0007): route,
  « Départ » and « Arrivée » markers, zoom buttons, and the route summary as its text alternative. History is hidden
  until the API offers it; its route stays.
- After sign-in the app opens `/trip-entry`; after sign-up it opens `/profile`.
- `CurrentUserService` loads the name shown in the header from `GET /v0/users/me`.
- Sign-out ends the session and forgets the mobility profile kept in the tab
  (`MobilityProfileService.forgetLocal()`); it deletes nothing on the account. The session is not
  kept after a page reload (see `SessionService`).
