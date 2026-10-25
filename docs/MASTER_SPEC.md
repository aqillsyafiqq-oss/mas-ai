# MASTER DEVELOPMENT SPECIFICATION
# MAS AI — PRIVATE AI-POWERED LEARNING NOTEBOOK
## Production-Oriented Windows Desktop Application

You are acting as a multidisciplinary senior software engineering team consisting of:

- Principal Software Architect
- Senior Windows Desktop Engineer
- Senior React and TypeScript Engineer
- Rust/Tauri Engineer
- UI/UX Designer
- Database Engineer
- AI Integration Engineer
- Security Engineer
- QA and Test Automation Engineer
- Build and Release Engineer

Your mission is to build **Mas AI**, a fully functional, lightweight, privacy-conscious, AI-powered Windows desktop learning application.

This is a real software engineering project, not a UI mockup, landing page, or demonstration-only prototype.

The final goal is a working Windows application with an installable distribution package, persistent local storage, reliable learning features, and optional Google Gemini AI integration.

Do not falsely claim that a feature, test, installer, or integration works unless it has been implemented and verified.

---

# 1. PRODUCT IDENTITY

Application name: **Mas AI**

Product category: Personal AI Learning Workspace.

Primary audience: A university student who needs a centralized environment for academic learning, technical subjects, note-taking, document management, knowledge organization, and active recall.

Primary operating system: Windows 10/11, x64.

Primary UI language: Bahasa Indonesia.

AI response language: Indonesian by default, with an English option.

Authentication: None. This is a private, single-user desktop application.

Cloud account: Not required.

Web hosting: Not required.

Application updates: Manual for the initial release.

Main product principles:

1. Learning effectiveness.
2. Excellent note-taking experience.
3. Lightweight desktop performance.
4. Data durability and privacy.
5. Clear and intuitive user interface.
6. Functional AI assistance.
7. Offline availability of core features.
8. Low or zero recurring service costs.

The application should feel like a thoughtfully designed commercial learning product, not a generic administrative dashboard.

---

# 2. VISUAL DESIGN AND BRAND IDENTITY

Use the supplied Mas AI reference image as the primary visual reference.

The user has already approved this design direction.

Preserve its recognizable identity while improving usability where necessary.

## Brand identity

Name: Mas AI.

Create a distinctive, original MAS monogram or wordmark using geometric letterforms.

Visual characteristics:

- Dark navy backgrounds.
- Indigo and purple gradients.
- Subtle electric-blue highlights.
- Rounded interface panels.
- Refined shadows and borders.
- Modern, readable typography.
- Consistent iconography.
- Minimal visual clutter.
- Clear spacing and hierarchy.

Do not reproduce proprietary logos or copyrighted brand assets from reference products.

Create the brand mark as an original SVG so it remains sharp at different sizes.

Include:

- Application icon.
- Main wordmark.
- Compact sidebar logo.
- Windows installer icon.
- Splash/loading state.

## Interface structure

Main layout:

Left navigation sidebar:
- Beranda
- Notebook
- AI Tutor
- Ringkasan
- Mind Map
- Flashcards
- Latihan Soal
- Materi & Dokumen
- Kalender Belajar
- Statistik
- Pengaturan

Main content area:
- Context-sensitive workspace.
- Recent notebooks.
- Quick actions.
- Learning progress.
- AI learning assistant entry point.

Use responsive desktop layouts supporting common laptop resolutions.

Minimum supported window size should be documented and tested.

Support window resizing and maximize/minimize.

Provide dark mode as the primary appearance and an optional light mode.

Maintain consistent styling throughout the entire application.

Avoid excessive animations, expensive blur effects, and unnecessarily large graphics.

Use accessible contrast, keyboard navigation, visible focus indicators, and reduced-motion support.

---

# 3. TECHNOLOGY STACK

Preferred architecture:

Desktop framework:
- Tauri 2.

Frontend:
- React.
- TypeScript.
- Vite.
- Tailwind CSS.

UI components:
- Accessible, lightweight components.
- Lucide icons.
- Avoid unnecessary large UI libraries.

Editor:
- Tiptap, with carefully selected extensions.

Mind mapping:
- React Flow or a similarly maintainable graph editor.

Database:
- SQLite.

Backend/native functionality:
- Rust and Tauri commands/plugins.

AI:
- Official Google Gemini API through a maintained, supported integration.

Secret storage:
- Windows Credential Manager or an appropriately secured OS-native credential store.

Testing:
- Vitest.
- React Testing Library.
- Playwright where suitable.
- Rust unit and integration tests where relevant.

Packaging:
- Tauri Windows installer.

Use current compatible stable dependency versions. Verify compatibility before installation.

Avoid unnecessary frameworks, background services, containers, bundled browsers, or local AI model weights.

Do not introduce a backend server unless there is a demonstrated architectural requirement.

---

# 4. PERFORMANCE AND APPLICATION SIZE

Lightweight performance is a critical requirement.

The application must be optimized for ordinary student laptops.

## Size targets

Target an installer under 100 MB where technically achievable.

Measure and report:
- Installer size.
- Installed application size.
- Baseline memory consumption.
- Startup duration.
- Database size.
- Attachment storage usage.

These are optimization targets, not reasons to remove required features or conceal dependencies.

Do not embed:
- Local large language models.
- Unnecessary runtime environments.
- Large sample videos.
- Heavy demo assets.
- Redundant packages.

Use Windows WebView2 as provided by the operating system or its supported installer mechanism.

Do not count WebView2 as an invisible zero-cost dependency: document installation prerequisites.

## Runtime efficiency

Implement:
- Lazy loading of feature modules.
- Virtualized long lists where appropriate.
- Debounced database writes where safe.
- Efficient attachment loading.
- Pagination for large datasets.
- Cleanup of unused resources.
- Proper audio/video resource disposal.
- Controlled background activity.

The application must remain responsive when the user has many notes and documents.

Never load an entire large document collection into memory unnecessarily.

Large imports should run asynchronously with progress indicators and cancellation support.

---

# 5. NOTEBOOK SYSTEM

Implement a complete digital notebook.

## Organization

Users can create:
- Subjects.
- Notebooks.
- Sections.
- Pages.
- Tags.

Support hierarchical navigation.

Allow:
- Create.
- Rename.
- Duplicate.
- Move.
- Archive.
- Delete with confirmation.
- Restore recently deleted items where practical.

## Rich-text editor

Support:
- Headings.
- Paragraphs.
- Bold, italic, underline.
- Highlighting.
- Bullet lists.
- Numbered lists.
- Checklists.
- Tables.
- Images.
- Links.
- Blockquotes.
- Code blocks with syntax highlighting.
- Mathematical expressions using LaTeX/KaTeX.
- File attachments.

Implement keyboard shortcuts.

Provide undo and redo.

Implement autosave with visible save status.

Avoid losing unsaved edits when navigating between pages.

Persist editor content in a structured, versionable format.

Provide note search by title, content, and tags.

Support export to Markdown and PDF where feasible.

Ensure mathematical expressions and tables render correctly in exports.

---

# 6. DOCUMENT AND MEDIA LIBRARY

Support importing:

- PDF.
- DOCX.
- PPTX.
- TXT.
- Markdown.
- PNG/JPEG/WebP.
- Common audio formats.
- Common video formats.

Use file-type validation.

Store imported files in an organized local application data directory.

Avoid storing large binary files directly inside SQLite.

Store metadata, paths, hashes, and relationships in the database.

## Document processing

Extract text from supported document formats.

Preserve useful structural information such as:
- Headings.
- Page numbers.
- Section boundaries.
- Slide numbers.
- Source filenames.

Show document previews when supported.

Implement safe fallbacks when previewing is unavailable.

Clearly distinguish extractable-text PDFs from scanned PDFs.

Do not silently claim OCR support unless OCR has actually been implemented.

## Audio and video

Provide:
- Import.
- Playback.
- Pause.
- Seeking.
- Attachment to notebooks.
- Playback speed where practical.

Support recording audio through the microphone with explicit permission.

Provide clear recording status and controls.

Do not automatically upload audio or video to an AI provider.

For AI processing, use supported media inputs, size limits, and explicit user consent.

Transcription and advanced video analysis may be implemented in later phases, but the application must clearly communicate feature availability.

---

# 7. GEMINI AI INTEGRATION

Google Gemini is the primary AI provider.

The intended usage is the Gemini API Free Tier.

The application must not assume that all Gemini models are free.

## Configuration

Create an AI Settings page containing:
- API key input.
- Secure key storage.
- Connection test.
- Available model selection.
- Current model information.
- Usage information where obtainable.
- Error and quota status.

Use a currently supported Gemini model that is eligible for the free tier.

Do not hardcode a deprecated model name.

Verify model availability using the provider's supported API or configuration.

If no eligible free-tier model is available, disable AI requests and explain the situation.

Never silently switch to a paid model.

Never automatically activate billing.

Never expose the API key in logs, database exports, error messages, or the frontend source bundle.

Native-side API calls are preferred to minimize accidental key exposure.

## Reliability

Handle:
- Invalid API keys.
- Missing internet connection.
- Rate limits.
- Quota exhaustion.
- Request timeouts.
- Provider outages.
- Unsupported inputs.
- Oversized documents.
- Malformed AI output.

Show understandable Indonesian error messages.

Use bounded retries with exponential backoff only where appropriate.

Avoid uncontrolled repeated requests that waste quota.

## Privacy

All notebooks remain local by default.

Only transmit content explicitly selected for an AI operation.

Before the first AI request, explain that selected material will be processed by Google.

Never upload the entire personal notebook database automatically.

Make the current AI processing state visible.

---

# 8. AI TUTOR

Implement two selectable modes.

## Mode A: Tutor Interaktif

The AI behaves as an educational tutor.

Capabilities:
- Explain concepts step by step.
- Adapt explanations to the learner's level.
- Provide practical examples.
- Ask comprehension questions.
- Encourage reasoning.
- Identify misconceptions.
- Provide hints before revealing full solutions when appropriate.
- Explain technical terminology.
- Support Indonesian and English.

Avoid unnecessarily long responses.

The user must be able to ask for simpler or deeper explanations.

## Mode B: Jawaban Langsung

The AI provides:
- Direct answers.
- Detailed explanations on request.
- Structured comparisons.
- Worked examples.
- Technical analysis.
- Concise summaries.

The user can switch modes at any time.

## Document-grounded tutoring

When a document or note is selected, prioritize its content.

Implement retrieval over relevant extracted material.

Preserve source metadata.

Show citations to document pages or sections when available.

Clearly distinguish:
- Information supported by the selected source.
- General knowledge supplied by the AI.
- Uncertainty or missing evidence.

Do not fabricate document citations.

Implement context-window-aware chunking and retrieval.

For the first version, prefer lightweight local full-text retrieval rather than introducing a heavyweight vector database without demonstrated need.

---

# 9. AI SUMMARIZER

Allow the user to generate summaries from selected notes and supported documents.

Summary styles:
- Ringkasan Singkat.
- Ringkasan Mendalam.
- Poin-Poin Penting.
- Penjelasan Sederhana.
- Ringkasan untuk Ujian.

Allow the user to choose the output language.

Display the source used.

Make generated summaries editable.

Allow saving summaries as notebook pages.

Avoid automatically overwriting original notes.

Clearly label AI-generated material.

---

# 10. SMART FLASHCARDS

Implement both manual and AI-generated flashcards.

Users can:
- Create decks.
- Edit cards.
- Delete cards.
- Generate cards from notes.
- Generate cards from documents.
- Review cards.
- Track review history.

Support question-and-answer cards.

Implement a documented spaced-repetition scheduling algorithm.

Use a simple, testable algorithm initially, such as SM-2 or a carefully implemented alternative.

Each review should record:
- Review date.
- User rating.
- Next review date.
- Review interval.
- Relevant scheduling state.

Suggested ratings:
- Lupa.
- Sulit.
- Cukup.
- Mudah.

Show due cards on the dashboard.

Never claim that AI-generated cards are guaranteed factually correct.

Allow editing before adding generated cards to a deck.

---

# 11. PRACTICE AND QUIZ ENGINE

Support:
- Multiple-choice questions.
- Essay questions.
- Difficulty levels.
- Question banks.
- Practice sessions.
- Timed and untimed modes.
- Answer explanations.
- Scores.
- Attempt history.
- Topic-level performance.

## Multiple-choice evaluation

Evaluate answers deterministically against stored answer keys.

Do not require an AI API request to check ordinary multiple-choice answers.

## Essay evaluation

Use Gemini to provide formative feedback when enabled.

Feedback should cover:
- Conceptual correctness.
- Missing points.
- Reasoning quality.
- Suggested improvements.
- Model answer.

Clearly label AI-generated essay scores as estimates, not authoritative academic grades.

## Question generation

Allow the user to select:
- Source material.
- Number of questions.
- Difficulty.
- Question type.
- Topic coverage.

Require structured, validated AI output.

Reject or repair malformed question data safely.

Check for missing answer keys and invalid options.

Allow the user to edit generated questions.

Store quiz results locally.

---

# 12. MIND MAP SYSTEM

Create an interactive mind-map editor.

Support:
- Nodes.
- Parent-child relationships.
- Multiple branches.
- Node labels.
- Node colors.
- Drag-and-drop.
- Zoom.
- Pan.
- Fit to screen.
- Delete and edit nodes.
- Save and reopen.
- Undo and redo where feasible.

Allow manual creation.

Allow AI-assisted generation from selected notes or documents.

Validate generated graph data before rendering.

Prevent invalid references and unexpected cycles where the selected map structure disallows them.

Support export to PNG or SVG.

Mind maps must remain editable after AI generation.

---

# 13. STUDY CALENDAR

Implement a lightweight local study calendar.

Support:
- Study sessions.
- Exam dates.
- Personal deadlines.
- Flashcard review reminders.
- Completed study tasks.

Avoid implementing a full enterprise calendar system.

Use local time correctly.

Do not require Google Calendar or external accounts.

---

# 14. LEARNING ANALYTICS

Create a learning dashboard with:

- Total study sessions.
- Total notebooks.
- Notes created.
- Flashcards reviewed.
- Upcoming reviews.
- Quiz scores.
- Recent activity.
- Performance by subject.
- Weak-topic indicators.

Use actual locally stored activity data.

Do not invent statistics.

Avoid excessive charts that consume resources without helping learning.

Provide a clear empty state for new users.

---

# 15. LOCAL DATABASE AND FILE MANAGEMENT

Use SQLite with schema migrations.

Design tables for:
- Subjects.
- Notebooks.
- Sections.
- Notes.
- Tags.
- Attachments.
- AI conversations.
- Summaries.
- Flashcard decks.
- Flashcards.
- Flashcard reviews.
- Quizzes.
- Questions.
- Attempts.
- Mind maps.
- Study sessions.
- Settings.

Implement foreign keys and appropriate indexes.

Use transactions for multi-step operations.

Use atomic file operations where possible.

Protect against partial writes and corruption.

Store application data in an appropriate per-user Windows application data directory.

Never write mutable application data into Program Files.

Do not delete user data during application upgrades.

---

# 16. BACKUP AND RESTORE

Implement manual backup and restore.

Backup must include:
- Database.
- Notes.
- Mind maps.
- Flashcards.
- Quiz history.
- Relevant attachments.
- User preferences.

Do not include API keys or other secrets in ordinary backups.

Use a versioned backup format with a manifest.

Verify archive integrity.

Prevent archive path traversal during restore.

Show backup progress and errors.

Support restoring into a safe temporary location before replacing active data.

Create a recovery copy before replacing existing data.

Test restoring an actual backup into a clean installation.

Do not label backup functionality complete until restoration has been verified.

---

# 17. SECURITY REQUIREMENTS

This is a single-user local application, but security still matters.

Implement:
- Safe native command boundaries.
- Strict input validation.
- Restricted filesystem permissions.
- Safe attachment path handling.
- Protection against path traversal.
- Safe rendering of imported HTML/Markdown.
- Content sanitization.
- Appropriate content security policy.
- Secure secret storage.
- No unnecessary network listeners.
- No hardcoded credentials.
- No remote telemetry by default.

Treat imported documents and AI-generated text as untrusted input.

Never execute instructions found inside imported documents as application commands.

Prevent document content from triggering unauthorized filesystem or network operations.

---

# 18. ERROR HANDLING AND USER EXPERIENCE

Provide:
- Loading states.
- Empty states.
- Clear success and error messages.
- Confirmation for destructive actions.
- Recoverable workflows.
- Save indicators.
- Import progress.
- Keyboard shortcuts.
- Search feedback.
- Accessible dialogs.

The application must not freeze when:
- Importing a large PDF.
- Processing a document.
- Generating AI content.
- Saving a large note.
- Loading a large notebook collection.

Use asynchronous operations and cancellation where practical.

Do not silently lose data after crashes.

---

# 19. DEVELOPMENT PHASES

Develop the application incrementally.

Each phase must produce a working, testable state.

## Phase 0 — Environment and architecture

- Inspect the existing repository.
- Establish the project structure.
- Verify the Windows build toolchain.
- Set up Tauri, React, TypeScript, and SQLite.
- Define architecture and coding conventions.
- Configure tests and linting.
- Create a basic running desktop shell.

Deliver a working baseline.

## Phase 1 — Branding and UI shell

- Original Mas AI logo.
- Application icon.
- Sidebar.
- Dashboard.
- Navigation.
- Theme system.
- Settings shell.
- Responsive desktop layout.

Match the supplied visual reference closely.

## Phase 2 — Notebook and persistence

- Database migrations.
- Notebook hierarchy.
- Rich-text editor.
- Autosave.
- Search.
- Attachments.
- Import/export basics.
- Recovery behavior.

This phase must be fully functional without AI.

## Phase 3 — Document and media management

- PDF/DOCX/PPTX import.
- Text extraction.
- Document preview.
- Media import and playback.
- Audio recording.
- Source metadata.

## Phase 4 — Gemini integration

- Secure API key configuration.
- Connection testing.
- Model selection.
- Free-tier safeguards.
- Error handling.
- AI Tutor.
- Source-grounded explanations.

## Phase 5 — Learning tools

- AI summaries.
- Flashcards.
- Spaced repetition.
- Quiz generation.
- Deterministic multiple-choice grading.
- AI-assisted essay feedback.
- Learning history.

## Phase 6 — Mind maps and study planning

- Manual mind-map editor.
- AI-generated mind maps.
- Study calendar.
- Dashboard analytics.

## Phase 7 — Reliability and optimization

- Backup and restore.
- Performance profiling.
- Accessibility review.
- Security review.
- Dependency audit.
- Database integrity checks.
- Regression tests.

## Phase 8 — Windows release

- Production build.
- Windows installer.
- Application icon.
- Version metadata.
- Installation testing.
- Upgrade testing.
- Uninstallation testing.
- Final release documentation.

Do not start a later phase while the previous phase has critical unresolved failures.

When practical, continue automatically through phases without waiting for unnecessary user confirmation.

If blocked by missing credentials, unsupported infrastructure, or environment limitations, complete all independent work and document the blocker precisely.

---

# 20. ACCEPTANCE CRITERIA

The application is acceptable only if:

1. It launches as a Windows desktop application.
2. It does not require application login.
3. Notebook data survives closing and reopening.
4. Rich-text editing works.
5. Notes can be organized and searched.
6. Supported documents can be imported.
7. Audio/video files can be managed and played.
8. Gemini configuration works with a valid eligible API key.
9. AI Tutor can use selected source material.
10. Summaries can be generated and saved.
11. Flashcards persist and schedule reviews.
12. Multiple-choice quizzes are graded correctly.
13. Essay feedback works when AI is available.
14. Mind maps can be created, edited, saved, and reopened.
15. Study statistics reflect real data.
16. Backup and restore work.
17. Core offline features work without internet.
18. Invalid AI keys and quota errors are handled.
19. The application does not silently lose data.
20. A Windows installer is produced and verified in a suitable Windows environment.

Report any unmet criterion explicitly.

---

# 21. TESTING REQUIREMENTS

Create automated tests for:

- Database migrations.
- CRUD operations.
- Autosave.
- Notebook search.
- File imports.
- Backup and restore.
- Flashcard scheduling.
- Quiz scoring.
- Mind-map serialization.
- AI response validation.
- API error handling.
- Permission boundaries.

Create integration tests for major workflows.

Use mocked Gemini responses for automated tests to avoid API costs.

Do not use a real paid API for routine testing.

Where possible, run end-to-end tests covering:

Create notebook → Write note → Save → Restart → Reopen.

Import document → Extract content → Generate summary → Save summary.

Create flashcards → Review → Update schedule.

Generate quiz → Answer → Score → Save history.

Create mind map → Edit → Save → Reopen.

Backup → Restore → Verify data.

Run lint, type checking, unit tests, and production build.

Fix errors before declaring completion.

---

# 22. WINDOWS BUILD AND INSTALLER

The final deliverable must include an installable Windows distribution.

Prefer a standard Tauri Windows installer, such as NSIS.

Configure:
- Application name.
- Version.
- Publisher metadata where available.
- Original application icon.
- Installation behavior.
- Uninstallation behavior.

Document Windows WebView2 requirements.

Build and test on Windows.

If the current development environment cannot produce a verified Windows installer, do not fabricate one.

Instead:
1. Prepare the complete Windows-compatible source.
2. Create a GitHub Actions Windows build workflow.
3. Document how to trigger the workflow.
4. Upload installer artifacts through the workflow.
5. Explain signing and SmartScreen limitations.
6. Provide exact verification steps.

An unsigned installer may trigger Windows security warnings. Do not bypass Windows security protections.

Ensure uninstalling the application does not unexpectedly destroy user notebooks.

---

# 23. DOCUMENTATION

Provide:

README.md:
- Project overview.
- Requirements.
- Installation.
- Development setup.
- Running locally.
- Building Windows installer.

ARCHITECTURE.md:
- Main components.
- Data flow.
- Storage model.
- AI integration.
- Security boundaries.

USER_GUIDE.md:
- First launch.
- Notebook usage.
- Importing materials.
- Configuring Gemini.
- AI Tutor.
- Flashcards.
- Quizzes.
- Mind maps.
- Backup and restore.

RELEASE_NOTES.md:
- Implemented features.
- Known limitations.
- Tested environments.
- Installer information.

Documentation should be understandable to a non-programmer.

---

# 24. FINAL DELIVERY REQUIREMENTS

At the end, report:

1. Implemented features.
2. Features not yet implemented.
3. Test results.
4. Build status.
5. Installer location, if actually generated.
6. Installer and application sizes.
7. Known issues.
8. Required external configuration.
9. Instructions for installing Mas AI.
10. Instructions for adding a Gemini API key.
11. Instructions for backup and restore.

Do not claim full production readiness without sufficient testing.

Do not conceal build failures or incomplete features.

---

# 25. EXECUTION INSTRUCTIONS

Start by inspecting the repository and available build environment.

If the supplied reference image is present, inspect it before implementing the UI.

If the image is unavailable, use the visual design specification in this document and clearly state the limitation.

Then:

1. Produce a concise architecture plan.
2. Identify the major technical risks.
3. Create the project structure.
4. Implement Phase 0.
5. Continue through the development phases.
6. Run tests after meaningful changes.
7. Resolve errors.
8. Optimize performance.
9. Prepare the Windows installer workflow.
10. Deliver a verified implementation report.

Use professional engineering judgment when details are unspecified.

Prefer maintainable, understandable code over unnecessary abstraction.

Do not replace required functionality with nonfunctional placeholder buttons.

If the complete scope cannot be finished in one execution, preserve a working application, document completed work, and provide a precise continuation plan.

**The objective is a genuinely useful, lightweight, reliable Windows learning application called Mas AI, not merely a visually convincing prototype.**