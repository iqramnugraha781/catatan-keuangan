import {
  Banknote,
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  Landmark,
  MoreHorizontal,
  Plane,
  Receipt,
  Shirt,
  ShoppingCart,
  Smartphone,
  Smile,
  UserCheck,
  Utensils,
  Wallet,
} from 'lucide-react';

interface CategoryIconProps {
  name: string;
  className?: string;
}

export function CategoryIcon({ name, className = 'w-5 h-5' }: CategoryIconProps) {
  switch (name) {
    case 'banknote':
      return <Banknote className={className} />;
    case 'credit-card':
      return <CreditCard className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'utensils':
      return <Utensils className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'receipt':
      return <Receipt className={className} />;
    case 'shopping-cart':
      return <ShoppingCart className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'home':
      return <Home className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'graduation-cap':
      return <GraduationCap className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'plane':
      return <Plane className={className} />;
    case 'shirt':
      return <Shirt className={className} />;
    case 'user-check':
      return <UserCheck className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'smile':
      return <Smile className={className} />;
    default:
      return <MoreHorizontal className={className} />;
  }
}
