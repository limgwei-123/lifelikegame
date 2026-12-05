import type { ComponentRef, RefObject } from 'react';
import type { ScrollView } from 'react-native';

// Native ScrollView already supports finger dragging.
export function useHorizontalDrag(_ref: RefObject<ComponentRef<typeof ScrollView> | null>, _itemCount: number) {}
