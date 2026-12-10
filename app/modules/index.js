// MODULE MANIFESTS — the single place where apps are declared (ModuleRegistry).
// To add an app: create app/modules/<id>.js exporting { mount(el, ctx), onParams?, unmount?, onVisibility? }
// and add a manifest here. It appears in the launcher, the desktop (new apps are
// appended automatically), search and the module center. See MODULES.md.
//
// Fields: id · name · icon · description · version · route (#hash) · load() · kinds (storage
// collections = data schema) · deps · settings (generic settings form) · core (cannot be disabled)
// · category (desktop folder family) · color (icon color) · widgets (desktop widget ids it feeds)
// · claudeActions (OS tools Claude may call for it, see core/os-tools.js) · permissions (connectors)
// · commands (palette entries).

export const MANIFESTS = [
  {
    id: 'calendar', name: 'Calendario', icon: 'calendar', version: '2.0.0', route: 'calendar', category: 'estudios', color: '#fb7a45',
    description: 'Calendario central: día, semana, mes, año, agenda y próximos. Capas, conflictos y sincronización con Google Calendar.',
    load: () => import('./calendar.js'), kinds: ['events', 'gcal'], deps: [], widgets: ['next', 'today', 'due'],
    claudeActions: ['list_events', 'check_conflicts', 'create_event', 'move_event', 'delete_event'], permissions: ['Google Calendar'],
    commands: [{ label: 'Nuevo evento', icon: 'plus', params: { action: 'new' } }, { label: 'Agenda de hoy', icon: 'calendar', params: { view: 'day' } }],
  },
  {
    id: 'dashboard', name: 'Panel clásico', icon: 'home', version: '1.0.0', route: 'panel', category: 'sistema', group: 'main',
    description: 'El panel de widgets en cuadrícula de la versión anterior.',
    load: () => import('./dashboard.js'), kinds: [], deps: [],
  },
  {
    id: 'summarizer', name: 'Chuletas y resúmenes', icon: 'feather', version: '2.0.0', route: 'summaries', group: 'main', category: 'estudios', color: '#38bdf8',
    description: 'Chuletas para copiar a mano (texto plano, máxima información en las caras que elijas) y resúmenes de estudio con formato, sin límite de páginas.',
    load: () => import('./summarizer.js'), kinds: ['convs', 'summaries', 'profiles'], deps: ['library'], claudeActions: ['open_summarizer'],
    settings: [
      { id: 'autoFix', label: 'Correcciones automáticas si una chuleta no cabe (máx.)', type: 'select', default: '1', options: [['0', 'Ninguna'], ['1', '1 intento'], ['2', '2 intentos']] },
      { id: 'maxSourceChars', label: 'Máximo de caracteres de apuntes por petición', type: 'number', default: 150000, min: 20000, max: 220000, step: 10000 },
    ],
    commands: [{ label: 'Nueva chuleta', icon: 'feather', params: { action: 'new', mode: 'chuleta' } }, { label: 'Nuevo resumen', icon: 'note', params: { action: 'new', mode: 'resumen' } }],
  },
  {
    id: 'library', name: 'Biblioteca', icon: 'folder', version: '1.0.0', route: 'library', group: 'main', category: 'estudios', color: '#5b8cff',
    description: 'Documentos, carpetas, asignaturas, etiquetas, favoritos y papelera.',
    load: () => import('./library.js'), kinds: ['docs', 'folders'], deps: [], claudeActions: ['list_documents', 'search'],
    commands: [{ label: 'Subir documentos', icon: 'upload', params: { action: 'upload' } }],
  },
  {
    id: 'planner', name: 'Planificador', icon: 'check2', version: '1.1.0', route: 'planner', group: 'study', category: 'estudios', color: '#a78bfa',
    description: 'Tareas Kanban, exámenes con temario, horario de clases y plan de estudio adaptativo.',
    load: () => import('./planner.js'), kinds: ['tasks', 'events', 'exams', 'sessions'], deps: [], widgets: ['exam', 'urgent'],
    claudeActions: ['list_tasks', 'create_task', 'complete_task', 'list_exams', 'list_study_sessions', 'replan_study'],
    settings: [
      { id: 'sessionLen', label: 'Duración de sesión de estudio (min)', type: 'number', default: 45, min: 15, max: 120 },
      { id: 'breakLen', label: 'Descanso entre sesiones (min)', type: 'number', default: 10, min: 0, max: 60 },
    ],
    commands: [{ label: 'Nueva tarea', icon: 'check2', params: { action: 'newTask' } }, { label: 'Nuevo examen', icon: 'exam', params: { action: 'newExam' } }],
  },
  {
    id: 'school', name: 'Notas y deberes', icon: 'graduation', version: '1.0.0', route: 'school', group: 'study', category: 'estudios', color: '#22c3a6',
    description: 'Díselo como en el chat: apunta notas en tu Google Sheets y deberes en Google Calendar (gris con ✅ al terminarlos).',
    load: () => import('./school.js'), kinds: ['homework', 'grades'], deps: [], permissions: ['Google Calendar', 'Google Sheets', 'Google Drive'],
    commands: [{ label: 'Apuntar nota o deberes', icon: 'graduation', params: {} }],
  },
  {
    id: 'grades', name: 'Calificaciones', icon: 'chart', version: '1.0.0', route: 'grades', group: 'study', category: 'estudios', color: '#f59e0b',
    description: 'Tus notas por asignatura y RA desde tu hoja de Google Sheets (solo lectura) y qué te falta para aprobar.',
    load: () => import('./grades.js'), kinds: [], deps: ['school'], permissions: ['Google Sheets'], widgets: ['grades'],
    commands: [{ label: 'Ver mis notas', icon: 'chart', params: {} }, { label: 'Actualizar notas desde Sheets', icon: 'refresh', params: { refresh: true } }],
  },
  {
    id: 'flashcards', name: 'Flashcards', icon: 'cards', version: '1.0.0', route: 'flashcards', group: 'study', category: 'estudios', color: '#e879a7',
    description: 'Tarjetas con repetición espaciada local y estadísticas.',
    load: () => import('./flashcards.js'), kinds: ['cards', 'decks'], deps: [],
    settings: [{ id: 'dailyNew', label: 'Tarjetas nuevas por día', type: 'number', default: 20, min: 0, max: 200 }],
    commands: [{ label: 'Repasar flashcards', icon: 'cards', params: { action: 'review' } }],
  },
  {
    id: 'exams', name: 'Simulador', icon: 'exam', version: '1.0.0', route: 'exams', group: 'study', category: 'estudios', color: '#f05d6c',
    description: 'Exámenes de práctica generados desde tus documentos, con corrección.',
    load: () => import('./exams.js'), kinds: ['quizzes'], deps: ['library'],
  },
  {
    id: 'retos', name: 'Retos', icon: 'zap', version: '1.0.0', route: 'retos', group: 'study', category: 'estudios', color: '#14b8c4',
    description: 'Minijuegos de repaso desde tus PDF: emparejar, ordenar, clasificar, completar y el intruso. Se generan con Claude y se juegan sin gastar más.',
    load: () => import('./retos.js'), kinds: ['challenges'], deps: ['library'],
    commands: [{ label: 'Nuevo reto de repaso', icon: 'zap', params: { action: 'new' } }],
  },
  {
    id: 'errors', name: 'Errores', icon: 'target', version: '1.0.0', route: 'errors', group: 'study', category: 'estudios', color: '#fb7a45',
    description: 'Cuaderno inteligente de errores con repaso dirigido.',
    load: () => import('./errors.js'), kinds: ['mistakes'], deps: [],
    settings: [{ id: 'autoSave', label: 'Guardar automáticamente los fallos del simulador', type: 'checkbox', default: true }],
  },
  {
    id: 'notes', name: 'Notas', icon: 'note', version: '1.0.0', route: 'notes', group: 'study', category: 'personal', color: '#e8b04b',
    description: 'Notas Markdown rápidas con enlaces, plantillas y autoguardado.',
    load: () => import('./notes.js'), kinds: ['notes'], deps: [], claudeActions: ['create_note'],
    commands: [{ label: 'Nueva nota', icon: 'note', params: { action: 'new' } }],
  },
  {
    id: 'projects', name: 'Proyectos', icon: 'kanban', version: '1.0.0', route: 'projects', category: 'empresa', color: '#e8b04b',
    description: 'Proyectos de empresa, ciberseguridad o personales con hitos en el calendario.',
    load: () => import('./projects.js'), kinds: ['projects'], deps: [], widgets: ['projects'], claudeActions: ['list_projects', 'add_milestone'],
    commands: [{ label: 'Nuevo proyecto', icon: 'kanban', params: { action: 'new' } }],
  },
  {
    id: 'finance', name: 'Finanzas', icon: 'wallet', version: '1.1.0', route: 'finance', category: 'finanzas', color: '#34c77b',
    description: 'Ingresos, gastos, sueldos y pagos recurrentes, pagos previstos y dinero libre del mes.',
    load: () => import('./finance.js'), kinds: ['money', 'recurring'], deps: [], widgets: ['finance'], claudeActions: ['finance_summary', 'add_movement'],
    commands: [{ label: 'Apuntar gasto o ingreso', icon: 'wallet', params: { action: 'new' } }, { label: 'Nuevo sueldo o pago recurrente', icon: 'refresh', params: { action: 'recurring' } }],
  },
  {
    id: 'chat', name: 'Chat con Claude', icon: 'chatspark', version: '2.0.0', route: 'chat', group: 'tools', category: 'herramientas', color: '#8ea2ff',
    description: 'Chats especializados (Todo el SO, Calendario, Estudios, Chuletas…) con herramientas del sistema, modelo y esfuerzo a elegir.',
    load: () => import('./chat.js'), kinds: ['chats'], deps: [],
    commands: [{ label: 'Nuevo chat con Claude', icon: 'chat', params: { action: 'new' } }],
  },
  {
    id: 'assistants', name: 'Asistentes IA', icon: 'bot', version: '1.0.0', route: 'assistants', group: 'tools', category: 'herramientas', color: '#c084fc',
    description: 'Asistentes especializados y personalizables sobre la misma infraestructura de IA.',
    load: () => import('./assistants.js'), kinds: ['assistants', 'achats'], deps: [],
  },
  {
    id: 'routine', name: 'Rutina', icon: 'sun', version: '1.0.0', route: 'rutina', group: 'tools', category: 'personal', color: '#f59e0b',
    description: 'Tu rutina diaria: levantarte a tu hora, lavarte la cara y los dientes… con recordatorios a horas variadas solo si aún no lo has hecho.',
    load: () => import('./routine.js'), kinds: ['habits', 'habitlog'], deps: [], widgets: ['routine'],
    commands: [{ label: 'Rutina de hoy', icon: 'sun', params: {} }, { label: 'Añadir hábito a la rutina', icon: 'plus', params: { action: 'new' } }],
  },
  {
    id: 'jarvis', name: 'Jarvis', icon: 'bot', version: '1.0.0', route: 'jarvis', group: 'tools', category: 'herramientas', color: '#36d6ff',
    description: 'Tu IA personal local: tu día, deberes, exámenes, notas y memoria, sin gastar tokens de Claude.',
    load: () => import('./jarvis.js'), kinds: ['jmemory'], deps: [],
    commands: [{ label: 'Preguntar a Jarvis', icon: 'bot', params: {} }, { label: 'Jarvis: qué tengo hoy', icon: 'calendar', params: { text: 'qué tengo hoy' } }],
  },
  {
    id: 'workout', name: 'Entreno', icon: 'dumbbell', version: '1.0.0', route: 'entreno', group: 'tools', category: 'personal', color: '#34c77b',
    description: 'Tus rutinas de PUSH y PIERNA en casa: series, kg y reps guardados, descanso con temporizador, técnica y progresión.',
    load: () => import('./workout.js'), kinds: ['workouts'], deps: [],
    commands: [{ label: 'Entreno PUSH', icon: 'dumbbell', params: { tab: 'push' } }, { label: 'Entreno PIERNA', icon: 'dumbbell', params: { tab: 'legs' } }],
  },
  {
    id: 'browser', name: 'Navegador', icon: 'globe', version: '1.0.0', route: 'navegador', group: 'tools', category: 'herramientas', color: '#5ac8fa',
    description: 'Navegador con Claude: en la app de Claude para ordenador, Claude busca y lee webs de verdad por ti (y tú también puedes usarlo); en el móvil abre Google o un chat de Claude con búsqueda web.',
    load: () => import('./browser.js'), kinds: ['browse'], deps: [],
    commands: [{ label: 'Abrir el navegador', icon: 'globe', params: {} }],
  },
  {
    id: 'focus', name: 'Concentración', icon: 'timer', version: '1.0.0', route: 'focus', group: 'tools', category: 'personal', color: '#f05d6c',
    description: 'Pomodoro, cronómetro, objetivos y gamificación discreta (opcional).',
    load: () => import('./focus.js'), kinds: ['focus'], deps: [], widgets: ['focus'],
    settings: [
      { id: 'work', label: 'Pomodoro: trabajo (min)', type: 'number', default: 25, min: 5, max: 120 },
      { id: 'short', label: 'Descanso corto (min)', type: 'number', default: 5, min: 1, max: 30 },
      { id: 'long', label: 'Descanso largo (min)', type: 'number', default: 15, min: 5, max: 60 },
      { id: 'focusMode', label: 'Modo concentración al empezar un Pomodoro (silencia avisos y oculta los widgets)', type: 'checkbox', default: true },
      { id: 'focusCalendar', label: 'Abrir el calendario de hoy al lado al empezar', type: 'checkbox', default: true },
      { id: 'logSessions', label: 'Apuntar cada Pomodoro como sesión de estudio en el calendario', type: 'checkbox', default: true },
      { id: 'gamification', label: 'Niveles, experiencia y logros', type: 'checkbox', default: true },
      { id: 'streaks', label: 'Mostrar rachas', type: 'checkbox', default: false },
      { id: 'weeklyGoal', label: 'Objetivo semanal de estudio (min)', type: 'number', default: 600, min: 0, max: 6000, step: 30 },
    ],
    commands: [{ label: 'Iniciar Pomodoro', icon: 'timer', params: { action: 'start' } }],
  },
  {
    id: 'modules', name: 'Módulos', icon: 'grid', version: '1.0.0', route: 'modules', core: true, group: 'system', category: 'sistema', color: '#7c879f',
    description: 'Activa, oculta, reordena y configura módulos. Solicitudes de funcionalidades.',
    load: () => import('./modules.js'), kinds: ['requests'], deps: [],
  },
  {
    id: 'settings', name: 'Ajustes', icon: 'settings', version: '2.0.0', route: 'settings', core: true, group: 'system', category: 'sistema', color: '#7c879f',
    description: 'Personalización, integraciones (Google Calendar), IA, datos y copias de seguridad.',
    load: () => import('./settings.js'), kinds: ['notifs'], deps: [],
  },
];
