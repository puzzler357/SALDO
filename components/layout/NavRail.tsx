import { Sidebar } from '../Sidebar';

interface NavRailProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  currentPage: string;
  onNavigate: (path: string) => void;
  onOpenHelp: () => void;
}

export function NavRail(props: NavRailProps) {
  return <Sidebar {...props} />;
}
