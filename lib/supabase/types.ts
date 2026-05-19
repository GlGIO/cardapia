// Auto-generated Supabase types placeholder
// Run: pnpm supabase gen types typescript --local > lib/supabase/types.ts
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export interface Database {
  public: {
    Tables: {
      restaurants: {
        Row: {
          id: string
          owner_user_id: string
          slug: string
          name: string
          plan: string
          qr_locked: boolean
          seasonal_mode_active: boolean
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['restaurants']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['restaurants']['Insert']>
      }
      dishes: {
        Row: {
          id: string
          restaurant_id: string
          name: string
          description: string | null
          price_in_cents: number
          photo_url: string | null
          is_seasonal_eligible: boolean
          is_visible: boolean
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['dishes']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['dishes']['Insert']>
      }
      image_jobs: {
        Row: {
          id: string
          restaurant_id: string
          dish_id: string
          status: string
          post_image_url: string | null
          captions: string[] | null
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['image_jobs']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['image_jobs']['Insert']>
      }
    }
  }
}
