<div align="center">

<img src="public/brand-logo.png" alt="MU Smart Campus logo" width="88" />

# MU Smart Campus

**A campus schedule, room availability, and utilization portal for Metropolitan University, Sylhet**

[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![TanStack Start](https://img.shields.io/badge/TanStack_Start-1.168-FF4154?style=flat-square)](https://tanstack.com/start)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)

</div>

---

## Overview

MU Smart Campus is a responsive web application that brings university routine information, room availability, course offers, and utilization summaries into one interface. Students can explore campus information without signing in. A faculty demo workspace provides tools for reviewing and locally managing routines, room bookings, and course offers.

The bundled schedule represents the Autumn Term 2026 and includes data for CSE, EEE, SWE, BBA, ENG, ECO, LAW, and DSC. The application is designed as an academic and demonstration project; faculty changes are stored in the current browser and are not shared across users.

## Screenshots

### Landing page

| Light theme | Dark theme |
| --- | --- |
| ![Landing page in light theme](docs/screenshots/landing-portal.jpg) | ![Landing page in dark theme](docs/screenshots/landing-portal-dark.jpg) |

### Student dashboard

![Student dashboard](docs/screenshots/student-dashboard.jpg)

## Features

### Student portal

- **Overview dashboard** with schedule context, current-slot information, and campus summary metrics.
- **Routine explorer** with search and filters for department, batch, section, day, time, faculty, course, and room.
- **Room availability** by day and time slot, with available, occupied, and booked states, room search, and room details.
- **Course offer browser** for exploring the bundled course data.
- **Utilization analytics** with charts and summaries of schedule and room usage.

### Faculty demo workspace

- **Faculty dashboard and routine views** for navigating the schedule.
- **Routine management** with editable entries and room/faculty conflict warnings.
- **Room booking** for selecting a room, day, and time, and reviewing local reservations.
- **Course offer management** with local edits and import support.

### Interface

- Responsive layouts for desktop and mobile.
- Light and dark themes.
- Route and page transitions, reusable UI components, and accessible controls built on Radix UI primitives.

## Application routes

| Route | Description |
| --- | --- |
| `/` | Landing page and portal entry points |
| `/student` | Student overview |
| `/student/routine` | Search and filter the class routine |
| `/student/rooms` | Check room status by day and time |
| `/student/course-offer` | Browse course offers |
| `/student/analytics` | View utilization summaries |
| `/faculty/login` | Demo faculty sign-in |
| `/faculty` | Faculty dashboard |
| `/faculty/routine` | Faculty routine view |
| `/faculty/manage` | Edit routine entries |
| `/faculty/book` | Manage room bookings |
| `/faculty/course-offer` | Manage course offers |

## Technology

| Area | Tools |
| --- | --- |
| Application | React 19, TypeScript, TanStack Start, TanStack Router |
| Styling and components | Tailwind CSS 4, Radix UI, Lucide React |
| State and data | Zustand, PapaParse, browser local storage |
| Charts | Recharts |
| Build and development | Vite, Nitro |
| Code quality | ESLint, Prettier |

## Getting started

### Requirements

- Node.js 20 or newer recommended (Node.js 18+ is documented by the project).
- npm. A Bun lockfile is also included.

### Install and run

```bash
git clone https://github.com/CodewithShahriar/MU-Smart-Campus.git
cd MU-Smart-Campus
npm install
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

## Available commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run build` | Create a production build |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |
| `npm run format` | Format project files with Prettier |

## Data and persistence

The application loads its initial datasets from these static files:

- `public/data/routine.csv` — class schedule
- `public/data/rooms.csv` — room inventory and capacities
- `public/data/course_offers.csv` — course offer source data

Routine and room data are parsed in the browser. Faculty demo edits, bookings, and course-offer changes are saved in browser local storage. They are specific to that browser and can be lost when its site data is cleared. Updating the CSV files changes the bundled starting data; it does not provide a shared editing service.

The current routine and room parsers expect the column formats used by the supplied CSV files. Keep their headers and structure consistent when updating the data.

## Demo and deployment limitations

This project is a front-end prototype, not an authoritative campus management service. Faculty sign-in is a client-side demo mechanism, and local-storage data is not synchronized between users or devices. Conflict checks are advisory and do not provide server-enforced booking guarantees. The application currently has no shared database, institutional authentication, server-side authorization, or audit history.

Before using the system for operational campus scheduling, connect it to institution-approved authentication and a shared backend, and enforce permissions and booking conflicts on the server.

## Project structure

```text
public/
  data/                 Bundled routine, room, and course-offer CSV files
src/
  components/
    analytics/          Utilization charts and summaries
    course/             Course-offer interfaces
    layout/             Student and faculty page shells
    routine/            Routine explorer components
    ui/                 Shared interface components
  lib/
    data/               Data types, parsers, store, and initialization
  routes/
    student/            Student portal routes
    faculty/            Faculty demo routes
docs/
  screenshots/          README preview images
```

## License and use

This project is intended for academic, internal campus, and demonstration use at Metropolitan University, Sylhet. No separate open-source license is currently specified in the repository.

<div align="center">
  <sub>Developed by <a href="https://github.com/CodewithShahriar">Code with Shahriar</a></sub>
</div>
