// MODULE MANIFESTS — the single place where modules are declared.
// To add a module: create app/modules/<id>.js exporting { mount(el, ctx), unmount?() }
// and add a manifest here. See MODULES.md. Nothing else in the app needs editing.
//
// Fields: id (unique, also storage namespace), name, icon, description, version,
// route (#hash), load() (lazy import), kinds (storage collections it owns),
// deps (other module ids it needs), settings (schema for the generic settings
// form), core (cannot be disabled), group (sidebar section), commands (palette).

export const MANIFESTS = [
  {
    id: 'dashboard', name: 'Inicio', icon: 'home', version: '1.0.0', route: 'home', core: true, group: 'main',
    description: 'Panel personalizable con widgets.',
    load: () => import('./dashboard.js'), kinds: [], deps: [],
  },
  {
    id: 'summarizer', name: 'Resúmenes', icon: 'feather', version: '1.0.0', route: 'summaries', group: 'main',
    description: 'Chat con Claude que convierte tus apuntes en resúmenes que caben a mano en N páginas.',
    load: () => import('./summarizer.js'), kinds: ['convs', 'summaries', 'profiles'], deps: ['library'],
    settings: [
      { id: 'autoFix', label: 'Correcciones automáticas por desbordamiento (máx.)', type: 'select', default: '1', options: [['0', 'Ninguna'], ['1', '1 intento'], ['2', '2 intentos']] },
      { id: 'maxSourceChars', label: 'Máximo de caracteres de apuntes por petición', type: 'number', default: 150000, min: 20000, max: 220000, step: 10000 },
    ],
    commands: [{ label: 'Nuevo resumen manuscrito', icon: 'feather', params: { action: 'new' } }, { label: 'Calibrar mi escritura', icon: 'ruler', params: { action: 'calibrate' } }],
  },
  {
    id: 'library', name: 'Biblioteca', icon: 'folder', version: '1.0.0', route: 'library', group: 'main',
    description: 'Documentos, carpetas, asignaturas, etiquetas, favoritos y papelera.',
    load: () => import('./library.js'), kinds: ['docs', 'folders'], deps: [],
    commands: [{ label: 'Subir documentos', icon: 'upload', params: { action: 'upload' } }],
  },
  {
    id: 'planner', name: 'Planificador', icon: 'calendar', version: '1.0.0', route: 'planner', group: 'study',
    description: 'Calendario, horario, exámenes, entregas, tareas Kanban y plan de estudio adaptativo.',
    load: () => import('./planner.js'), kinds: ['tasks', 'events', 'exams', 'sessions'], deps: [],
    settings: [
      { id: 'sessionLen', label: 'Duración de sesión de estudio (min)', type: 'number', default: 45, min: 15, max: 120 },
      { id: 'breakLen', label: 'Descanso entre sesiones (min)', type: 'number', default: 10, min: 0, max: 60 },
    ],
    commands: [{ label: 'Nueva tarea', icon: 'check2', params: { action: 'newTask' } }, { label: 'Nuevo examen', icon: 'exam', params: { action: 'newExam' } }],
  },
  {
    id: 'school', name: 'Notas y deberes', icon: 'graduation', version: '1.0.0', route: 'school', group: 'study',
    description: 'Díselo como en el chat: apunta notas en tu Google Sheets y deberes en Google Calendar (gris con ✅ al terminarlos).',
    load: () => import('./school.js'), kinds: ['homework', 'grades'], deps: [],
    commands: [{ label: 'Apuntar nota o deberes', icon: 'graduation', params: {} }],
  },
  {
    id: 'flashcards', name: 'Flashcards', icon: 'cards', version: '1.0.0', route: 'flashcards', group: 'study',
    description: 'Tarjetas con repetición espaciada local y estadísticas.',
    load: () => import('./flashcards.js'), kinds: ['cards', 'decks'], deps: [],
    settings: [{ id: 'dailyNew', label: 'Tarjetas nuevas por día', type: 'number', default: 20, min: 0, max: 200 }],
    commands: [{ label: 'Repasar flashcards', icon: 'cards', params: { action: 'review' } }],
  },
  {
    id: 'exams', name: 'Simulador', icon: 'exam', version: '1.0.0', route: 'exams', group: 'study',
    description: 'Exámenes de práctica generados desde tus documentos, con corrección.',
    load: () => import('./exams.js'), kinds: ['quizzes'], deps: ['library'],
  },
  {
    id: 'errors', name: 'Errores', icon: 'target', version: '1.0.0', route: 'errors', group: 'study',
    description: 'Cuaderno inteligente de errores con repaso dirigido.',
    load: () => import('./errors.js'), kinds: ['mistakes'], deps: [],
    settings: [{ id: 'autoSave', label: 'Guardar automáticamente los fallos del simulador', type: 'checkbox', default: true }],
  },
  {
    id: 'notes', name: 'Notas', icon: 'note', version: '1.0.0', route: 'notes', group: 'study',
    description: 'Notas Markdown rápidas con enlaces, plantillas y autoguardado.',
    load: () => import('./notes.js'), kinds: ['notes'], deps: [],
    commands: [{ label: 'Nueva nota', icon: 'note', params: { action: 'new' } }],
  },
  {
    id: 'chat', name: 'Chat con Claude', icon: 'chat', version: '1.0.0', route: 'chat', group: 'tools',
    description: 'Chat con Claude eligiendo modelo y esfuerzo en cada mensaje.',
    load: () => import('./chat.js'), kinds: ['chats'], deps: [],
    commands: [{ label: 'Nuevo chat con Claude', icon: 'chat', params: { action: 'new' } }],
  },
  {
    id: 'assistants', name: 'Asistentes IA', icon: 'bot', version: '1.0.0', route: 'assistants', group: 'tools',
    description: 'Asistentes especializados y personalizables sobre la misma infraestructura de IA.',
    load: () => import('./assistants.js'), kinds: ['assistants', 'achats'], deps: [],
  },
  {
    id: 'focus', name: 'Concentración', icon: 'timer', version: '1.0.0', route: 'focus', group: 'tools',
    description: 'Pomodoro, cronómetro, objetivos y gamificación discreta (opcional).',
    load: () => import('./focus.js'), kinds: ['focus'], deps: [],
    settings: [
      { id: 'work', label: 'Pomodoro: trabajo (min)', type: 'number', default: 25, min: 5, max: 120 },
      { id: 'short', label: 'Descanso corto (min)', type: 'number', default: 5, min: 1, max: 30 },
      { id: 'long', label: 'Descanso largo (min)', type: 'number', default: 15, min: 5, max: 60 },
      { id: 'gamification', label: 'Niveles, experiencia y logros', type: 'checkbox', default: true },
      { id: 'streaks', label: 'Mostrar rachas', type: 'checkbox', default: false },
      { id: 'weeklyGoal', label: 'Objetivo semanal de estudio (min)', type: 'number', default: 600, min: 0, max: 6000, step: 30 },
    ],
    commands: [{ label: 'Iniciar Pomodoro', icon: 'timer', params: { action: 'start' } }],
  },
  {
    id: 'modules', name: 'Módulos', icon: 'grid', version: '1.0.0', route: 'modules', core: true, group: 'system',
    description: 'Activa, oculta, reordena y configura módulos. Solicitudes de funcionalidades.',
    load: () => import('./modules.js'), kinds: ['requests'], deps: [],
  },
  {
    id: 'settings', name: 'Ajustes', icon: 'settings', version: '1.0.0', route: 'settings', core: true, group: 'system',
    description: 'Apariencia, IA, datos, copias de seguridad.',
    load: () => import('./settings.js'), kinds: [], deps: [],
  },
];
