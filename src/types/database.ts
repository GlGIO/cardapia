// Auto-generated — run `pnpm db:types` to regenerate
// supabase gen types typescript --local > src/types/database.ts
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
          updated_at: string
          logo_url: string | null
        }
        Insert: Omit<Database['public']['Tables']['restaurants']['Row'], 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['restaurants']['Insert']>
      }
      categories: {
        Row: {
          id: string
          restaurant_id: string
          name: string
          position: number
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['categories']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['categories']['Insert']>
      }
      dishes: {
        Row: {
          id: string
          restaurant_id: string
          category_id: string | null
          name: string
          description: string | null
          price_in_cents: number
          photo_url: string | null
          is_seasonal_eligible: boolean
          is_visible: boolean
          archived: boolean
          position: number
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['dishes']['Row'], 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['dishes']['Insert']>
      }
      ai_jobs: {
        Row: {
          id: string
          restaurant_id: string
          dish_id: string | null
          kind: 'description' | 'caption' | 'post_image'
          status: 'queued' | 'processing' | 'done' | 'failed'
          priority: number
          result: Json | null
          error: string | null
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['ai_jobs']['Row'], 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['ai_jobs']['Insert']>
      }
      ai_usage: {
        Row: {
          id: string
          restaurant_id: string
          kind: string
          tokens_in: number | null
          tokens_out: number | null
          cost_usd_micro: number | null
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['ai_usage']['Row'], 'id' | 'created_at'>
        Update: never
      }
      menu_views: {
        Row: {
          id: number
          restaurant_id: string
          day: string
          views: number
        }
        Insert: Omit<Database['public']['Tables']['menu_views']['Row'], 'id'>
        Update: Partial<Database['public']['Tables']['menu_views']['Insert']>
      }
      pending_uploads: {
        Row: {
          dish_id: string
          kind: 'original' | 'optimized'
          storage_path: string
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['pending_uploads']['Row'], 'created_at'>
        Update: Partial<Database['public']['Tables']['pending_uploads']['Insert']>
      }
      plans: {
        Row: {
          id: string
          name: string
          dish_limit: number
          ai_generations_per_month: number
          price_brl_cents: number
        }
        Insert: Omit<Database['public']['Tables']['plans']['Row'], 'id'>
        Update: Partial<Database['public']['Tables']['plans']['Insert']>
      }
      stripe_events: {
        Row: {
          id: string
          processed_at: string
        }
        Insert: Database['public']['Tables']['stripe_events']['Row']
        Update: never
      }
    }
    Views: {
      public_menu: {
        Row: {
          id: string
          name: string
          slug: string
          logo_url: string | null
          seasonal_mode_active: boolean
        }
      }
    }
    Functions: Record<string, never>
    Enums: Record<string, never>
  }
}
