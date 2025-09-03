module.exports = {
    async rewrites() {
      return [
        {
          source: '/api/nestjs/:path*',
          destination: 'http://localhost:8000/:path*',
        },
      ];
    },
    
    // Se você já tem outras configurações, mantenha-as aqui
    // Por exemplo:
    // reactStrictMode: true,
    // images: { domains: ['example.com'] },
  };