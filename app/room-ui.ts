// What the friend page draws only in a room, a dialog or the result screen. app/page.tsx loads
// it after the lobby has drawn (`fromRoomUi`), so the lobby does not wait for the board, the
// result screen and the dialog library.
export { default as ChessBoard } from '@/components/chess-board';
export { default as ResultScreen } from '@/components/result-screen';
export { default as CapturedTray } from '@/components/captured-tray';
export { default as GameActions } from '@/components/game-actions';
export { default as GameRecord } from '@/components/game-record';
export { default as QuickChat, EmoteImage } from '@/components/quick-chat';
export { default as GameSheet } from '@/components/game-sheet';
export { default as MobileDock } from '@/components/mobile-dock';
export { GameTopBar } from '@/components/game-bars';
export {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
export {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
export {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
export { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
export { default as ClubDialogContent } from '@/components/club-dialog';
export { default as OfferAnswer } from '@/components/offer-answer';
export { default as NextGameChoice } from '@/components/next-game';
export { default as WatchNote } from '@/components/watch-note';
export { default as LeisureTable } from '@/components/leisure-table';
export { default as LeisureOptions } from '@/components/leisure-options';
export { default as HandicapPanel } from '@/components/handicap-panel';
export { LobbyAiSetup } from '@/components/ai-setup';
export { OpeningTable } from '@/components/leisure-table';
