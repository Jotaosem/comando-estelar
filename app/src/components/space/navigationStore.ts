import { create } from 'zustand';
import type { ProyectoView } from '../../data/proyectoView';

export type NivelNavegacion = 'galaxia' | 'planeta' | 'etapa';

interface NavigationState {
  nivel: NivelNavegacion;
  areaId: string | null;
  proyecto: ProyectoView | any | null;
  etapa: any | null;
  searchQuery: string;
  isSearchDropdownOpen: boolean;
  centrarTrigger: number;
  resetInicioTrigger: number;
  chatAbierto: boolean;
  chatProyectoId: string | null;
  chatPreguntaInicial?: string;

  // Acciones puras de navegación
  irAGalaxia: () => void;
  volverAlInicio: () => void;
  seleccionarArea: (areaId: string) => void;
  seleccionarProyecto: (proyecto: ProyectoView | any) => void;
  seleccionarEtapa: (etapa: any) => void;
  volverUnNivel: () => void;
  setSearchQuery: (query: string) => void;
  setIsSearchDropdownOpen: (open: boolean) => void;
  triggerCentrar: () => void;
  abrirChatConProyecto: (proyectoId: string, preguntaInicial?: string) => void;
  cerrarChat: () => void;
  setChatAbierto: (abierto: boolean) => void;
}

export const useNavigationStore = create<NavigationState>((set, get) => ({
  nivel: 'galaxia',
  areaId: null,
  proyecto: null,
  etapa: null,
  searchQuery: '',
  isSearchDropdownOpen: false,
  centrarTrigger: 0,
  resetInicioTrigger: 0,
  chatAbierto: false,
  chatProyectoId: null,
  chatPreguntaInicial: undefined,

  setIsSearchDropdownOpen: (open: boolean) => {
    set({ isSearchDropdownOpen: open });
  },

  triggerCentrar: () => {
    set((state) => ({ centrarTrigger: state.centrarTrigger + 1 }));
  },

  abrirChatConProyecto: (proyectoId: string, preguntaInicial?: string) => {
    set({
      chatAbierto: true,
      chatProyectoId: proyectoId,
      chatPreguntaInicial: preguntaInicial,
    });
  },

  cerrarChat: () => {
    set({ chatAbierto: false, chatPreguntaInicial: undefined });
  },

  setChatAbierto: (abierto: boolean) => {
    set({ chatAbierto: abierto });
  },

  setSearchQuery: (query: string) => {
    set({ searchQuery: query });
  },

  irAGalaxia: () => {
    set({
      nivel: 'galaxia',
      areaId: null,
      proyecto: null,
      etapa: null,
    });
  },

  volverAlInicio: () => {
    set((state) => ({
      nivel: 'galaxia',
      areaId: null,
      proyecto: null,
      etapa: null,
      searchQuery: '',
      isSearchDropdownOpen: false,
      centrarTrigger: state.centrarTrigger + 1,
      resetInicioTrigger: state.resetInicioTrigger + 1,
    }));
  },

  seleccionarArea: (areaId: string) => {
    set({
      nivel: 'galaxia',
      areaId,
    });
  },

  seleccionarProyecto: (proyecto: ProyectoView | any) => {
    set({
      nivel: 'planeta',
      areaId: proyecto.area_solicitante,
      proyecto,
      etapa: null,
    });
  },

  seleccionarEtapa: (etapa: any) => {
    set({
      nivel: 'etapa',
      etapa,
    });
  },

  volverUnNivel: () => {
    const { nivel } = get();
    if (nivel === 'etapa') {
      set({ nivel: 'planeta', etapa: null });
    } else if (nivel === 'planeta') {
      set({ nivel: 'galaxia', proyecto: null, etapa: null });
    }
  },
}));
