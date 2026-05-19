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
          name: string
          slug: string
          logo_url: string | null
          seasonal_mode_active: boolean
          qr_locked: boolean
          qr_png_url: string | null
          plan: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          current_period_end: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          owner_user_id: string
          name: string
          slug: string
          logo_url?: string | null
          seasonal_mode_active?: boolean
          qr_locked?: boolean
          qr_png_url?: string | null
          plan?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          current_period_end?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          owner_user_id?: string
          name?: string
          slug?: string
          logo_url?: string | null
          seasonal_mode_active?: boolean
          qr_locked?: boolean
          qr_png_url?: string | null
          plan?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          current_period_end?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          id: string
          restaurant_id: string
          name: string
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          restaurant_id: string
          name: string
          position: number
          created_at?: string
        }
        Update: {
          id?: string
          restaurant_id?: string
          name?: string
          position?: number
          created_at?: string
        }
        Relationships: []
      }
      dishes: {
        Row: {
          id: string
          restaurant_id: string
          category_id: string | null
          name: string
          ingredients: string | null
          description: string | null
          price_cents: number
          photo_url: string | null
          photo_enhanced_url: string | null
          is_seasonal_eligible: boolean
          seasonal_price_cents: number | null
          seasonal_name_override: string | null
          seasonal_description_override: string | null
          position: number
          archived: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          restaurant_id: string
          category_id?: string | null
          name: string
          ingredients?: string | null
          description?: string | null
          price_cents: number
          photo_url?: string | null
          photo_enhanced_url?: string | null
          is_seasonal_eligible?: boolean
          seasonal_price_cents?: number | null
          seasonal_name_override?: string | null
          seasonal_description_override?: string | null
          position?: number
          archived?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          restaurant_id?: string
          category_id?: string | null
          name?: string
          ingredients?: string | null
          description?: string | null
          price_cents?: number
          photo_url?: string | null
          photo_enhanced_url?: string | null
          is_seasonal_eligible?: boolean
          seasonal_price_cents?: number | null
          seasonal_name_override?: string | null
          seasonal_description_override?: string | null
          position?: number
          archived?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_jobs: {
        Row: {
          id: string
          restaurant_id: string
          dish_id: string | null
          kind: 'description' | 'caption' | 'post_image'
          status: 'queued' | 'processing' | 'done' | 'failed'
          priority: number
          attempts: number
          error: string | null
          result_url: string | null
          result_text: string | null
          captions: Json | null
          parent_job_id: string | null
          started_at: string | null
          processing_timeout_at: string | null
          finished_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          restaurant_id: string
          dish_id?: string | null
          kind: 'description' | 'caption' | 'post_image'
          status?: 'queued' | 'processing' | 'done' | 'failed'
          priority?: number
          attempts?: number
          error?: string | null
          result_url?: string | null
          result_text?: string | null
          captions?: Json | null
          parent_job_id?: string | null
          started_at?: string | null
          processing_timeout_at?: string | null
          finished_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          restaurant_id?: string
          dish_id?: string | null
          kind?: 'description' | 'caption' | 'post_image'
          status?: 'queued' | 'processing' | 'done' | 'failed'
          priority?: number
          attempts?: number
          error?: string | null
          result_url?: string | null
          result_text?: string | null
          captions?: Json | null
          parent_job_id?: string | null
          started_at?: string | null
          processing_timeout_at?: string | null
          finished_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          id: string
          restaurant_id: string
          kind: string
          tokens: number
          cost_cents: number
          created_at: string
        }
        Insert: {
          id?: string
          restaurant_id: string
          kind: string
          tokens?: number
          cost_cents?: number
          created_at?: string
        }
        Update: never
        Relationships: []
      }
      menu_views: {
        Row: {
          id: number
          restaurant_id: string
          day: string
          hits: number
        }
        Insert: {
          restaurant_id: string
          day: string
          hits?: number
        }
        Update: {
          restaurant_id?: string
          day?: string
          hits?: number
        }
        Relationships: []
      }
      pending_uploads: {
        Row: {
          dish_id: string
          restaurant_id: string
          kind: 'dish_photo' | 'logo'
          upload_path: string
          expires_at: string
        }
        Insert: {
          dish_id: string
          restaurant_id: string
          kind: 'dish_photo' | 'logo'
          upload_path: string
          expires_at: string
        }
        Update: {
          dish_id?: string
          restaurant_id?: string
          kind?: 'dish_photo' | 'logo'
          upload_path?: string
          expires_at?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          code: string
          stripe_price_id: string | null
          monthly_brl_cents: number
          dish_limit: number
          ai_limit_monthly: number
          seasonal_enabled: boolean
          queue_priority: number
        }
        Insert: {
          code: string
          stripe_price_id?: string | null
          monthly_brl_cents: number
          dish_limit: number
          ai_limit_monthly: number
          seasonal_enabled?: boolean
          queue_priority?: number
        }
        Update: {
          code?: string
          stripe_price_id?: string | null
          monthly_brl_cents?: number
          dish_limit?: number
          ai_limit_monthly?: number
          seasonal_enabled?: boolean
          queue_priority?: number
        }
        Relationships: []
      }
      stripe_events: {
        Row: {
          id: string
          processed_at: string
        }
        Insert: {
          id: string
          processed_at?: string
        }
        Update: never
        Relationships: []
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
        Relationships: []
      }
    }
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
