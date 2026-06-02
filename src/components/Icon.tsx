/**
 * Wrapper de íconos basado en lucide-react.
 *
 * ⚠️ IMPORTANTE — Performance:
 * Importamos solo los íconos que la app usa realmente para que Vite haga
 * tree-shaking de todo lo demás. Si necesitás un ícono nuevo:
 *   1. Buscalo en https://lucide.dev/icons/ (ej. "wrench").
 *   2. Agregalo al import de abajo en PascalCase (`Wrench`).
 *   3. Agregalo al mapa `iconMap` con su nombre en kebab-case (`'wrench'`).
 *
 * Si pasás un `name` que no está mapeado, el componente devuelve `Square`
 * como fallback visible en vez de romper el render.
 */

import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Banknote,
  Bell,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Coins,
  Copy,
  Database,
  DatabaseZap,
  DownloadCloud,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileQuestion,
  FileStack,
  Files,
  Folder,
  Gauge,
  HandCoins,
  House,
  LayoutList,
  Loader,
  Lock,
  LogOut,
  Minus,
  Moon,
  PawPrint,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Scroll,
  ScrollText,
  Search,
  Settings,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  UploadCloud,
  User,
  UserPlus,
  UserX,
  Wrench,
  X,
  Zap,
  LucideProps,
} from 'lucide-react';
import { FC } from 'react';

/**
 * Mapeo nombre-kebab → componente Lucide.
 *
 * Ordenado alfabéticamente para facilitar mantenimiento. Si agregás un nuevo
 * ícono, ponelo en su lugar alfabético tanto acá como en el import de arriba.
 *
 * Algunos nombres tienen aliases (ej. 'paw' y 'paw-print') porque el rediseño
 * y los componentes legacy usan variantes distintas.
 */
const iconMap: Record<string, FC<LucideProps>> = {
  'alert-octagon':    AlertOctagon,
  'alert-triangle':   AlertTriangle,
  'arrow-right':      ArrowRight,
  'arrow-up':         ArrowUp,
  'banknote':         Banknote,
  'bell':             Bell,
  'building-2':       Building2,
  'calendar-clock':   CalendarClock,
  'calendar-days':    CalendarDays,
  'calendar-x-2':     CalendarX2,
  'check':            Check,
  'check-circle-2':   CheckCircle2,
  'chevron-right':    ChevronRight,
  'clipboard':        ClipboardList,
  'clipboard-list':   ClipboardList,
  'cloud-check':      CheckCircle2,
  'coins':            Coins,
  'copy':             Copy,
  'database':         Database,
  'database-zap':     DatabaseZap,
  'download-cloud':   DownloadCloud,
  'external-link':    ExternalLink,
  'eye':              Eye,
  'eye-off':          EyeOff,
  'file-down':        FileDown,
  'file-question':    FileQuestion,
  'file-stack':       FileStack,
  'files':            Files,
  'folder':           Folder,
  'gauge':            Gauge,
  'hand-coins':       HandCoins,
  'house':            House,
  'layout-list':      LayoutList,
  'loader':           Loader,
  'lock':             Lock,
  'log-out':          LogOut,
  'logout':           LogOut,
  'minus':            Minus,
  'moon':             Moon,
  'paw':              PawPrint,
  'paw-print':        PawPrint,
  'pencil':           Pencil,
  'plus':             Plus,
  'refresh':          RefreshCw,
  'refresh-cw':       RefreshCw,
  'rotate-ccw':       RotateCcw,
  'route':            Route,
  'scroll':           Scroll,
  'scroll-text':      ScrollText,
  'search':           Search,
  'settings':         Settings,
  'settings-2':       Settings2,
  'shield-alert':     ShieldAlert,
  'sliders-horizontal': SlidersHorizontal,
  'square':           Square,
  'sun':              Sun,
  'trash-2':          Trash2,
  'trending-down':    TrendingDown,
  'trending-up':      TrendingUp,
  'triangle-alert':   TriangleAlert,
  'upload-cloud':     UploadCloud,
  'user':             User,
  'user-plus':        UserPlus,
  'user-x':           UserX,
  'wrench':           Wrench,
  'x':                X,
  'zap':              Zap,
};

interface IconProps extends Omit<LucideProps, 'name'> {
  /** Nombre del ícono en kebab-case (ej. 'file-stack', 'log-out'). */
  name: string;
}

export const Icon = ({
  name,
  size = 18,
  className = '',
  strokeWidth = 1.85,
  ...rest
}: IconProps) => {
  const LucideIcon = iconMap[name] ?? Square;
  return (
    <LucideIcon
      size={size}
      strokeWidth={strokeWidth}
      className={className}
      {...rest}
    />
  );
};
