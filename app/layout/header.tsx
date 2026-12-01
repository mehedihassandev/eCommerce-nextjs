'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import {
  ComponentPropsWithoutRef,
  forwardRef,
  useEffect,
  useState,
} from 'react';
import { motion } from 'framer-motion';
import {
  LogOut,
  MenuIcon,
  Package,
  ShoppingBag,
  User as UserIcon,
  XIcon,
} from 'lucide-react';

import { Badge } from '@/components/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from '@/components/ui/navigation-menu';
import { useAuth } from '@/hooks/useAuth/useAuth';
import { cn } from '@/lib/utils';
import { useCartStore } from '@/stores/cart-store';
import { useWhitelistStore } from '@/stores/whitelist-store';

import { navItems } from '../navigation/menu';
import { ROUTER } from '../navigation/router';

export const Header = () => {
  const navigate = useRouter();
  const path = usePathname();
  const isHome = path === '/';

  const [isScrolled, setIsScrolled] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchVisible, setIsSearchVisible] = useState(false);

  const { cartItems } = useCartStore();
  const { whitelistItems } = useWhitelistStore();
  const { user, logout } = useAuth();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };

    window.addEventListener('scroll', handleScroll);

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const handleSearchClick = () => {
    setIsSearchVisible(!isSearchVisible);
  };

  const handleSignOut = async () => {
    await logout();
    setIsMenuOpen(false);
    navigate.push(ROUTER.HOME);
    navigate.refresh();
  };

  const userInitial = (user?.name || user?.username || user?.email || 'U')
    .charAt(0)
    .toUpperCase();

  return (
    <header
      className={cn(
        'fixed top-0 left-0 w-full z-[9999] transition-colors duration-300 shadow-md',
        isScrolled || !isHome ? 'bg-white' : 'bg-black/65  backdrop-blur-md',
      )}
    >
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center gap-4">
        <div className="flex items-center justify-between shrink-0">
          <span
            className={cn(
              'text-3xl font-bold cursor-pointer font-noto text-primary whitespace-nowrap',
            )}
            onClick={() => navigate.push(ROUTER.HOME)}
          >
            e-com
          </span>
        </div>
        <nav className="hidden md:flex space-x-8">
          <NavigationMenu>
            <NavigationMenuList>
              {navItems.map((item, index) => (
                <NavigationMenuItem key={`${item.title}-${item.href}-${index}`}>
                  {item.hasSubMenu ? (
                    <>
                      <NavigationMenuTrigger
                        className={cn(
                          'bg-transparent hover:bg-transparent font-medium font-noto text-sm hover:text-primary',
                          isScrolled || !isHome
                            ? 'text-gray-700'
                            : 'text-white bg-transparent hover:bg-transparent',
                        )}
                      >
                        {item.title}
                      </NavigationMenuTrigger>
                      <NavigationMenuContent>
                        <ul className="grid gap-3 p-6 md:w-[400px] lg:w-[500px] lg:grid-cols-[.75fr_1fr] font-medium font-noto text-sm">
                          {item.subMenu?.map((subItem, subIndex) => (
                            <Item
                              key={`${subItem.title}-${subItem.href}-${subIndex}`}
                              title={subItem.title}
                              href={subItem.href}
                              description={subItem.description}
                            />
                          ))}
                        </ul>
                      </NavigationMenuContent>
                    </>
                  ) : (
                    item.href && (
                      <Link href={item.href} legacyBehavior passHref>
                        <NavigationMenuLink
                          className={cn(
                            navigationMenuTriggerStyle(),
                            'bg-transparent hover:bg-transparent font-medium font-noto text-sm hover:text-primary',
                            isScrolled || !isHome
                              ? 'text-gray-700'
                              : 'text-white hover:bg-transparent',
                          )}
                        >
                          {item.title}
                        </NavigationMenuLink>
                      </Link>
                    )
                  )}
                </NavigationMenuItem>
              ))}
            </NavigationMenuList>
          </NavigationMenu>
        </nav>
        <div className="flex items-center space-x-3 lg:space-x-5 shrink-0">
          {navItems.map(
            (item, index) =>
              item.ariaLabel && (
                <Link
                  key={`${item.ariaLabel}-${item.to}-${index}`}
                  className={cn(
                    'hover:bg-transparent font-medium font-noto hover:text-primary hidden md:block',
                    isScrolled || !isHome
                      ? 'text-gray-700'
                      : 'text-white hover:text-white',
                  )}
                  href={item.to || ''}
                  onClick={
                    item.ariaLabel === 'Search' ? handleSearchClick : undefined
                  }
                >
                  <Badge
                    count={
                      item.ariaLabel === 'Wishlist'
                        ? whitelistItems.length
                        : item.ariaLabel === 'Cart'
                        ? cartItems.length
                        : 0
                    }
                    className={cn(
                      'bg-red-600 w-5 h-5 rounded-full flex items-center justify-center -top-2 -right-2',
                    )}
                  >
                    {item.icon && <item.icon className="h-5 w-5" />}
                  </Badge>
                </Link>
              ),
          )}

          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className={cn(
                    'hidden md:inline-flex items-center gap-2 px-2 hover:bg-primary/10',
                    isScrolled || !isHome ? 'text-gray-700' : 'text-white',
                  )}
                >
                  <Avatar className="h-7 w-7">
                    <AvatarImage
                      src={user.avatar || undefined}
                      alt={user.name || user.email}
                    />
                    <AvatarFallback className="bg-primary text-white text-xs">
                      {userInitial}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden lg:inline text-sm font-noto max-w-[120px] truncate">
                    {user.name || user.username}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 z-[10001]">
                <DropdownMenuLabel className="font-noto">
                  <p className="text-sm font-semibold truncate">
                    {user.name || user.username}
                  </p>
                  <p className="text-xs text-primary font-medium truncate">
                    @{user.username}
                  </p>
                  <p className="text-xs text-muted-foreground font-normal truncate">
                    {user.email}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => navigate.push(`/${ROUTER.ORDERS}`)}
                  className="cursor-pointer font-noto"
                >
                  <Package className="mr-2 h-4 w-4" />
                  My Orders
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate.push(`/${ROUTER.CHECKOUT}`)}
                  className="cursor-pointer font-noto"
                >
                  <ShoppingBag className="mr-2 h-4 w-4" />
                  Shopping Cart
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleSignOut}
                  className="cursor-pointer text-red-600 focus:text-red-600 font-noto"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => navigate.push(`/${ROUTER.LOGIN}`)}
              className="hidden md:inline-flex font-poppins text-white"
            >
              <UserIcon className="h-4 w-4 mr-1.5" />
              Sign In
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label="Menu"
            className={cn(
              'block md:hidden',
              isScrolled || !isHome ? 'text-gray-700' : 'text-white',
            )}
            onClick={() => setIsMenuOpen(!isMenuOpen)}
          >
            {isMenuOpen ? (
              <XIcon className="h-6 w-6" />
            ) : (
              <MenuIcon className="h-6 w-6" />
            )}
          </Button>
        </div>

        <motion.div
          initial={{ opacity: 0, x: '100%' }}
          animate={{
            opacity: isSearchVisible ? 1 : 0,
            x: isSearchVisible ? 0 : '100%',
          }}
          transition={{ duration: 0.3 }}
          className="absolute right-80 top-0 mt-4 mr-4"
        >
          {isSearchVisible && (
            <Input
              placeholder="Search"
              className="p-2 rounded-md bg-transparent focus:ring-2 focus:ring-primary focus:outline-none placeholder:text-white text-white"
            />
          )}
        </motion.div>
      </div>

      {/** Mobile Menu **/}
      {isMenuOpen && (
        <div className="fixed inset-0 z-[9998] bg-black bg-opacity-50 md:hidden">
          <div className="fixed right-0 top-0 h-full w-full bg-white shadow-lg overflow-y-auto">
            <div className="flex items-center p-6 justify-between">
              <h4
                className={cn('text-3xl font-bold cursor-pointer font-noto')}
                onClick={() => {
                  setIsMenuOpen(false);
                  navigate.push(ROUTER.HOME);
                }}
              >
                e-com
              </h4>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close"
                onClick={() => setIsMenuOpen(false)}
              >
                <XIcon className="h-8 w-8 text-black" />
              </Button>
            </div>
            <NavigationMenu>
              <NavigationMenuList className="flex flex-col p-4 space-y-4">
                {navItems.map((item, index) => (
                  <NavigationMenuItem
                    key={`${item.title}-${item.href}-${index}`}
                  >
                    {item.hasSubMenu ? (
                      <>
                        <NavigationMenuTrigger
                          className={cn(
                            'bg-transparent hover:bg-transparent font-medium font-noto text-sm text-gray-700',
                          )}
                        >
                          {item.title}
                        </NavigationMenuTrigger>
                        <NavigationMenuContent>
                          <ul className="grid gap-3 p-6">
                            {item.subMenu?.map((subItem, subIndex) => (
                              <Item
                                key={`${subItem.title}-${subItem.href}-${subIndex}`}
                                title={subItem.title}
                                href={subItem.href}
                                description={subItem.description}
                              />
                            ))}
                          </ul>
                        </NavigationMenuContent>
                      </>
                    ) : (
                      item.href && (
                        <Link href={item.href} legacyBehavior passHref>
                          <NavigationMenuLink
                            onClick={() => setIsMenuOpen(false)}
                            className={cn(
                              navigationMenuTriggerStyle(),
                              'bg-transparent hover:bg-transparent font-medium font-noto text-sm text-gray-700',
                            )}
                          >
                            {item.title}
                          </NavigationMenuLink>
                        </Link>
                      )
                    )}
                  </NavigationMenuItem>
                ))}
              </NavigationMenuList>
            </NavigationMenu>
            <div className="px-6 py-4 border-t space-y-3">
              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 font-noto"
                  onClick={() => {
                    setIsMenuOpen(false);
                    navigate.push(`/${ROUTER.WHITELIST}`);
                  }}
                >
                  Wishlist ({whitelistItems.length})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 font-noto"
                  onClick={() => {
                    setIsMenuOpen(false);
                    navigate.push(`/${ROUTER.CHECKOUT}`);
                  }}
                >
                  Cart ({cartItems.length})
                </Button>
              </div>
              {user ? (
                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full font-noto"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate.push(`/${ROUTER.ORDERS}`);
                    }}
                  >
                    My Orders
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full font-noto"
                    onClick={handleSignOut}
                  >
                    Sign Out ({user.name || user.username})
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  className="w-full font-poppins text-white"
                  onClick={() => {
                    setIsMenuOpen(false);
                    navigate.push(`/${ROUTER.LOGIN}`);
                  }}
                >
                  Sign In
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export default Header;

interface ItemProps extends ComponentPropsWithoutRef<'a'> {
  title: string;
  href: string;
  description?: string;
}

const Item = forwardRef<HTMLAnchorElement, ItemProps>(
  ({ className, title, href, description, ...props }, ref) => {
    return (
      <li>
        <NavigationMenuLink asChild>
          <Link
            ref={ref}
            href={href}
            className={cn(
              'block select-none space-y-1 rounded-md p-3 leading-none no-underline outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground',
              className,
            )}
            {...props}
          >
            <p className="text-sm font-medium font-noto leading-none">
              {title}
            </p>
            {description && (
              <p className="line-clamp-2 text-sm font-noto leading-snug text-muted-foreground">
                {description}
              </p>
            )}
          </Link>
        </NavigationMenuLink>
      </li>
    );
  },
);

Item.displayName = 'Item';
