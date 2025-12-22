// theme.js - Centralized Theme Configuration

export const THEMES = {
    blue: {
      gradientColors: ['#4facfe', '#00f2fe'],
      textColor: 'white',
      textSecondary: 'rgba(255,255,255,0.8)',
      textTertiary: 'rgba(255,255,255,0.6)',
      isDark: false,
    },
    purple: {
      gradientColors: ['#a8edea', '#fed6e3'],
      textColor: '#2d3436',
      textSecondary: 'rgba(45,52,54,0.8)',
      textTertiary: 'rgba(45,52,54,0.6)',
      isDark: false,
    },
    orange: {
      gradientColors: ['#fa709a', '#fee140'],
      textColor: 'white',
      textSecondary: 'rgba(255,255,255,0.8)',
      textTertiary: 'rgba(255,255,255,0.6)',
      isDark: false,
    },
    green: {
      gradientColors: ['#30cfd0', '#330867'],
      textColor: 'white',
      textSecondary: 'rgba(255,255,255,0.8)',
      textTertiary: 'rgba(255,255,255,0.6)',
      isDark: true,
    },
    pink: {
      gradientColors: ['#ff9a9e', '#fecfef'],
      textColor: '#2d3436',
      textSecondary: 'rgba(45,52,54,0.8)',
      textTertiary: 'rgba(45,52,54,0.6)',
      isDark: false,
    },
    sunset: {
      gradientColors: ['#ffecd2', '#fcb69f'],
      textColor: '#2d3436',
      textSecondary: 'rgba(45,52,54,0.8)',
      textTertiary: 'rgba(45,52,54,0.6)',
      isDark: false,
    },
    ocean: {
      gradientColors: ['#2E3192', '#1BFFFF'],
      textColor: 'white',
      textSecondary: 'rgba(255,255,255,0.8)',
      textTertiary: 'rgba(255,255,255,0.6)',
      isDark: true,
    },
    fire: {
      gradientColors: ['#f12711', '#f5af19'],
      textColor: 'white',
      textSecondary: 'rgba(255,255,255,0.8)',
      textTertiary: 'rgba(255,255,255,0.6)',
      isDark: false,
    },
  };
  
  // Set your active theme here - just change this one line!
  export const THEME = THEMES.sunset;
  
  // Helper function to get icon color based on theme
  export const getIconColor = (opacity = 1) => {
    if (THEME.isDark) {
      return `rgba(255, 255, 255, ${opacity})`;
    }
    return `rgba(45, 52, 54, ${opacity})`;
  };
  
  // Helper function for card backgrounds
  export const getCardBackground = (opacity = 0.15) => {
    if (THEME.isDark) {
      return `rgba(255, 255, 255, ${opacity})`;
    }
    return `rgba(45, 52, 54, ${opacity})`;
  };
  
  // Helper function for borders
  export const getBorderColor = (opacity = 0.2) => {
    if (THEME.isDark) {
      return `rgba(255, 255, 255, ${opacity})`;
    }
    return `rgba(45, 52, 54, ${opacity})`;
  };